import json
import os
import re
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

USERNAME_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")
SHORTCODE_RE = re.compile(r"/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)")
VIDEO_EXTENSIONS = {"mp4", "mov", "m4v", "webm", "mkv"}


def first_value(row, *keys):
    for key in keys:
        value = row.get(key)
        if value not in (None, ""):
            return value
    return None


def _extract_message_records(payload):
    """Turn gallery-dl's message tuples into metadata records plus a queue flag."""
    records = []
    queued = False
    items = payload if isinstance(payload, list) else [payload]
    for item in items:
        if isinstance(item, dict):
            records.append(item)
            continue
        if not isinstance(item, list) or len(item) < 3 or not isinstance(item[2], dict):
            continue
        msg_type, url, metadata = item[0], item[1], dict(item[2])
        if msg_type == 6 and isinstance(url, str) and "instagram.com" in url:
            queued = True
            continue
        if msg_type != 3 or not isinstance(url, str) or not url.startswith(("http://", "https://")):
            continue
        # Message.Url carries the direct media URL as the second tuple value.
        # Gallery-dl metadata itself uses display_url/video_url fields.
        metadata.setdefault("url", url)
        records.append(metadata)
    return records, queued


def parse_gallery_dl_output(stdout):
    """Parse gallery-dl --dump-json output (pretty JSON array or JSON lines)."""
    text = (stdout or "").strip()
    if not text:
        return [], False
    try:
        payload = json.loads(text)
        return _extract_message_records(payload)
    except json.JSONDecodeError:
        pass
    records = []
    queued = False
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            payload = json.loads(line)
        except json.JSONDecodeError:
            continue
        found, is_queue = _extract_message_records(payload)
        records.extend(found)
        queued = queued or is_queue
    return records, queued


def cookie_values():
    """Optional authorized Instagram session cookies from GALLERY_DL_COOKIES."""
    raw = os.environ.get("GALLERY_DL_COOKIES", "").strip()
    if not raw:
        return {}
    cookies = {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return {str(k): str(v) for k, v in parsed.items() if k and v is not None}
        if isinstance(parsed, list):
            for item in parsed:
                if isinstance(item, dict) and item.get("name"):
                    cookies[str(item["name"])] = str(item.get("value", ""))
            return cookies
    except json.JSONDecodeError:
        pass
    for part in raw.split(";"):
        if "=" in part:
            name, value = part.split("=", 1)
            if name.strip():
                cookies[name.strip()] = value.strip()
    return cookies


def write_cookie_file():
    cookies = cookie_values()
    if not cookies:
        return None
    handle = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    handle.write("# Netscape HTTP Cookie File\n")
    for name, value in cookies.items():
        handle.write(f".instagram.com\tTRUE\t/\tTRUE\t0\t{name}\t{value}\n")
    handle.close()
    return handle.name


def normalize_records(records):
    """Group gallery-dl's post-level metadata and nested _files into post rows."""
    grouped = {}
    for row in records:
        if not isinstance(row, dict):
            continue
        shortcode = first_value(row, "post_shortcode", "shortcode", "shortCode")
        post_url = first_value(row, "post_url", "post_permalink", "permalink")
        if not shortcode and isinstance(post_url, str):
            match = SHORTCODE_RE.search(post_url)
            shortcode = match.group(1) if match else None
        if not shortcode:
            continue

        file_rows = row.get("_files") if isinstance(row.get("_files"), list) else [row]
        post = grouped.setdefault(str(shortcode), {
            "shortCode": str(shortcode),
            "id": str(first_value(row, "post_id", "id") or shortcode),
            "caption": str(first_value(row, "post_caption", "caption", "description") or ""),
            "timestamp": first_value(row, "post_date", "timestamp", "date"),
            "url": post_url or f"https://www.instagram.com/p/{shortcode}/",
            "images": [],
            "childPosts": [],
            "videoUrl": None,
        })
        for media in file_rows:
            if not isinstance(media, dict):
                continue
            video_url = first_value(media, "video_url", "videoUrl")
            image_url = first_value(media, "display_url", "displayUrl", "image_url")
            direct_url = first_value(media, "url", "file_url", "media_url")
            media_url = video_url or image_url or direct_url
            if not isinstance(media_url, str) or not media_url.startswith(("https://", "http://")):
                continue
            parsed_media_url = urlparse(media_url)
            # gallery-dl can place the Instagram post permalink in "url";
            # it is not a downloadable media file and must never be imported.
            if (parsed_media_url.hostname or "").lower().endswith("instagram.com"):
                continue
            extension = str(first_value(media, "extension", "file_extension") or parsed_media_url.path.rsplit(".", 1)[-1]).lower()
            media_type = str(first_value(media, "post_type", "media_type", "type") or "").lower()
            is_video = bool(video_url) or extension in VIDEO_EXTENSIONS or "video" in media_type or bool(media.get("is_video"))
            if is_video:
                post["videoUrl"] = post["videoUrl"] or media_url
                # Keep the cover image as the poster for a video or Reel.
                poster_url = image_url
                if poster_url and poster_url != media_url:
                    try:
                        poster_host = (urlparse(poster_url).hostname or "").lower()
                    except ValueError:
                        poster_host = ""
                    if poster_host and not poster_host.endswith("instagram.com") and poster_url not in post["images"]:
                        post["images"].append(poster_url)
                post["childPosts"].append({"type": "video", "videoUrl": media_url})
            elif media_url not in post["images"]:
                post["images"].append(media_url)
                post["childPosts"].append({"type": "image", "displayUrl": media_url})

    output = []
    for post in grouped.values():
        # A permalink/metadata record without a direct media file is not an
        # importable post. Do not emit empty posts that the importer counts.
        if not post["images"] and not post["videoUrl"]:
            continue
        if post["videoUrl"]:
            post["type"] = "Video"
            post["productType"] = "clips" if "/reel/" in str(post["url"]) or "/reels/" in str(post["url"]) else "video"
        else:
            post["type"] = "Sidecar" if len(post["images"]) > 1 else "Image"
            post["productType"] = "carousel_container" if len(post["images"]) > 1 else "image"
        post["displayUrl"] = post["images"][0] if post["images"] else None
        output.append(post)
    return output

def gallery_dl_records(username, limit):
    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Invalid Instagram username.")
    url = f"https://www.instagram.com/{username}/"
    # --post-range keeps large profiles bounded. --dump-json prints metadata
    # only, so extraction does not download media into the container.
    command = ["gallery-dl", "--dump-json", "--post-range", f"1-{limit}", url]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if config:
        command[1:1] = ["--config", config]
    cookie_file = write_cookie_file()
    if cookie_file:
        command[1:1] = ["--cookies", cookie_file]
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=int(os.environ.get("GALLERY_DL_TIMEOUT_SECONDS", "150")),
            check=False,
        )
    finally:
        if cookie_file:
            try:
                os.unlink(cookie_file)
            except OSError:
                pass
    records, queued = parse_gallery_dl_output(result.stdout)
    if not records:
        if queued:
            raise RuntimeError(
                "Instagram returned a login wall. Add authorized GALLERY_DL_COOKIES for this account."
            )
        detail = (result.stderr or "gallery-dl could not read this public profile.")[-800:]
        raise RuntimeError(detail)
    return records


def instaloader_records(username, limit):
    """Last-resort provider. Return the same normalized post shape as gallery-dl."""
    import instaloader

    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Invalid Instagram username.")
    loader = instaloader.Instaloader(quiet=True, download_pictures=False,
        download_videos=False, download_video_thumbnails=False,
        save_metadata=False, compress_json=False)
    for name, value in cookie_values().items():
        loader.context._session.cookies.set(name, value, domain=".instagram.com", path="/")
    profile = instaloader.Profile.from_username(loader.context, username)
    if profile.is_private:
        raise RuntimeError("Only public Instagram profiles can be imported.")
    posts = []
    for post in profile.get_posts():
        if len(posts) >= limit:
            break
        media_rows = []
        if post.typename == "GraphSidecar":
            for node in post.get_sidecar_nodes():
                media_rows.append({
                    "video_url": getattr(node, "video_url", None) if node.is_video else None,
                    "display_url": getattr(node, "display_url", None),
                    "is_video": bool(node.is_video),
                })
        else:
            media_rows.append({
                "video_url": post.video_url if post.is_video else None,
                "display_url": post.url,
                "is_video": bool(post.is_video),
            })
        posts.append({
            "post_shortcode": post.shortcode,
            "post_id": str(post.mediaid),
            "post_caption": post.caption or "",
            "post_date": post.date_utc.isoformat() if post.date_utc else None,
            "post_url": f"https://www.instagram.com/p/{post.shortcode}/",
            "_files": media_rows,
        })
    return posts


def extract_with_fallback(username, limit):
    failures = []
    for provider, fetch in (
        ("gallery-dl", gallery_dl_records),
        ("instaloader", instaloader_records),
    ):
        try:
            records = fetch(username, limit)
            items = normalize_records(records)
            if items:
                return items, provider
            failures.append(f"{provider}: returned no usable media")
        except Exception as error:
            failures.append(f"{provider}: {str(error)[:220]}")
    raise RuntimeError("All extraction providers failed. " + " | ".join(failures))


def instaloader_profile(username):
    import instaloader
    loader = instaloader.Instaloader(quiet=True, download_pictures=False,
        download_videos=False, download_video_thumbnails=False,
        save_metadata=False, compress_json=False)
    profile = instaloader.Profile.from_username(loader.context, username)
    return {
        "username": profile.username,
        "full_name": profile.full_name or username,
        "biography": profile.biography or "",
        "profile_pic_url": profile.profile_pic_url,
        "external_url": profile.external_url,
        "followers": profile.followers,
        "following": profile.followees,
        "is_verified": profile.is_verified,
        "is_private": profile.is_private,
    }


def extract(username, limit):
    return normalize_records(gallery_dl_records(username, limit))


def gallery_dl_info(username):
    url = f"https://www.instagram.com/{username}/info/"
    command = ["gallery-dl", "--dump-json", url]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if config:
        command[1:1] = ["--config", config]
    cookie_file = write_cookie_file()
    if cookie_file:
        command[1:1] = ["--cookies", cookie_file]
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=int(os.environ.get("GALLERY_DL_PROFILE_TIMEOUT_SECONDS", "20")),
            check=False,
        )
    finally:
        if cookie_file:
            try:
                os.unlink(cookie_file)
            except OSError:
                pass
    rows, _ = parse_gallery_dl_output(result.stdout)
    return rows


def profile_from_records(username, records):
    def owner_value(*keys):
        for row in records:
            if not isinstance(row, dict):
                continue
            candidates = [row]
            if isinstance(row.get("user"), dict):
                candidates.insert(0, row["user"])
            for candidate in candidates:
                value = first_value(candidate, *keys)
                if value not in (None, ""):
                    return value
        return None

    return {
        "username": username,
        "full_name": owner_value("full_name", "fullname", "owner_fullname", "owner_full_name", "fullName") or username,
        "biography": owner_value("biography", "owner_biography", "bio") or "",
        "profile_pic_url": owner_value("profile_pic_url_hd", "profile_pic_url", "owner_profile_picture", "profile_picture"),
        "external_url": owner_value("external_url", "owner_external_url", "externalUrl"),
        "followers": owner_value("follower_count", "followers", "followers_count", "count_followed", "owner_followers"),
        "following": owner_value("following_count", "following", "count_follow", "owner_following"),
        "is_verified": bool(owner_value("is_verified", "verified", "owner_verified") or False),
        "is_private": bool(owner_value("is_private", "is_private_account") or False),
    }



class Handler(BaseHTTPRequestHandler):
    server_version = "EsogramGalleryDL/1.1"

    def send_json(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Ignore tracking/query parameters added by browsers and link previews.
        request_path = urlparse(self.path).path
        if request_path == "/healthz":
            self.send_json(200, {
                "ok": True,
                "provider": "gallery-dl",
                "service": "EsogramGalleryDL/1.1",
                "providers": ["gallery-dl", "instaloader"],
                "cookies": bool(cookie_values()),
                "config": bool(os.environ.get("GALLERY_DL_CONFIG", "").strip()),
            })
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        request_path = urlparse(self.path).path
        if request_path not in ("/extract", "/profile"):
            self.send_json(404, {"error": "not_found"})
            return
        expected = os.environ.get("GALLERY_DL_TOKEN", "")
        supplied = self.headers.get("authorization", "")
        if not expected or supplied != f"Bearer {expected}":
            self.send_json(401, {"error": "unauthorized"})
            return
        try:
            size = int(self.headers.get("content-length", "0"))
            if size < 2 or size > 4096:
                self.send_json(400, {"error": "invalid_request"})
                return
            body = json.loads(self.rfile.read(size))
            username = str(body.get("username", "")).strip().lstrip("@")
            if not USERNAME_RE.fullmatch(username):
                self.send_json(400, {"error": "Invalid Instagram username."})
                return
            limit = max(1, min(200, int(body.get("limit", 100))))
            items, provider = extract_with_fallback(username, limit)
            if request_path == "/profile":
                if provider == "instaloader":
                    profile = instaloader_profile(username)
                else:
                    # The profile metadata call is a best-effort enrichment. A
                    # slow /info/ request must not discard already extracted posts.
                    try:
                        info_records = gallery_dl_info(username)
                    except Exception:
                        info_records = []
                    profile = profile_from_records(username, info_records)
                self.send_json(200, {"profile": profile, "posts": items, "provider": provider})
            else:
                self.send_json(200, {"items": items, "count": len(items), "provider": provider})
        except subprocess.TimeoutExpired:
            self.send_json(504, {"error": "extract_timeout"})
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            self.send_json(400, {"error": str(error)[:200]})
        except Exception as error:
            self.send_json(502, {"error": str(error)[:800]})

    def log_message(self, fmt, *args):
        # Do not log request bodies, tokens, or Instagram cookie material.
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    if not os.environ.get("GALLERY_DL_TOKEN"):
        raise SystemExit("GALLERY_DL_TOKEN must be set before the service starts.")
    port = int(os.environ.get("PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
