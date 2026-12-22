import json
import os
import re
import subprocess
import sys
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
    command = ["gallery-dl", "--dump-json", "-o", "extractor.instagram.include=posts,reels", "--post-range", f"1-{limit}", url]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if config:
        command[1:1] = ["--config", config]
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=int(os.environ.get("GALLERY_DL_TIMEOUT_SECONDS", "150")),
        check=False,
    )
    if result.returncode != 0 and not result.stdout.strip():
        detail = (result.stderr or "gallery-dl could not read this public profile.")[-800:]
        raise RuntimeError(detail)
    records = []
    for line in result.stdout.splitlines():
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    if not records and result.returncode != 0:
        raise RuntimeError((result.stderr or "gallery-dl returned no media.")[-800:])
    return records


def extract(username, limit):
    return normalize_records(gallery_dl_records(username, limit))


def gallery_dl_info(username):
    url = f"https://www.instagram.com/{username}/info/"
    command = ["gallery-dl", "--dump-json", url]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if config:
        command[1:1] = ["--config", config]
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=int(os.environ.get("GALLERY_DL_TIMEOUT_SECONDS", "60")),
        check=False,
    )
    if result.returncode != 0:
        return []
    rows = []
    for line in result.stdout.splitlines():
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            continue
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
    server_version = "EsogramGalleryDL/1.0"

    def send_json(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            self.send_json(200, {"ok": True, "provider": "gallery-dl"})
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path not in ("/extract", "/profile"):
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
            limit = max(1, min(200, int(body.get("limit", 100))))
            records = gallery_dl_records(username, limit)
            items = normalize_records(records)
            if self.path == "/profile":
                info_records = gallery_dl_info(username)
                self.send_json(200, {"profile": profile_from_records(username, info_records + records), "posts": items, "provider": "gallery-dl"})
            else:
                self.send_json(200, {"items": items, "count": len(items), "provider": "gallery-dl"})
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
