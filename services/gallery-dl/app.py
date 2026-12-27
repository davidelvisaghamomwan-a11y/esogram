import hmac
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

USERNAME_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")
SHORTCODE_RE = re.compile(r"/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)")
VIDEO_EXTENSIONS = {"mp4", "mov", "m4v", "webm", "mkv"}
ISO_FORMAT = "%Y-%m-%dT%H:%M:%SZ"
_INSTALOADER_PROFILE_CACHE = {}
_GALLERY_PROFILE_HINT_CACHE = {}
COOKIE_ENV_VARS = ("GALLERY_DL_COOKIES", "GALLERY_DL_COOKIE")


class ProviderError(RuntimeError):
    """Structured extraction failure with an HTTP status and stable code."""

    def __init__(self, code, message, status=502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def iso_utc(value):
    """Normalize provider dates to UTC ISO-8601 (YYYY-MM-DDTHH:MM:SSZ)."""
    if value is None or value == "":
        return None
    text = str(value).strip()
    if not text:
        return None
    if isinstance(value, (int, float)) or re.fullmatch(r"\d+(\.\d+)?", text):
        try:
            seconds = float(value)
        except (TypeError, ValueError):
            return None
        if seconds > 1e11:
            seconds /= 1000.0
        try:
            dt = datetime.fromtimestamp(seconds, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    else:
        normalized = text[:-1] + "+00:00" if text.endswith(("Z", "z")) else text
        dt = None
        try:
            dt = datetime.fromisoformat(normalized)
        except ValueError:
            try:
                dt = parsedate_to_datetime(text)
            except (TypeError, ValueError, IndexError):
                return None
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(timezone.utc)
    return dt.strftime(ISO_FORMAT)


def _is_instagram_page_host(host):
    """True only for instagram.com page hosts, not *.cdninstagram.com media CDNs."""
    host = (host or "").strip().lower().rstrip(".")
    return host == "instagram.com" or host.endswith(".instagram.com")


def _public_media_url(value):
    """Only direct http(s) media URLs; Instagram permalinks are metadata."""
    if not isinstance(value, str) or not value.startswith(("https://", "http://")):
        return None
    host = (urlparse(value).hostname or "").lower()
    if not host or _is_instagram_page_host(host):
        return None
    return value


def first_value(row, *keys):
    for key in keys:
        value = row.get(key)
        if value not in (None, ""):
            return value
    return None


def _extract_message_records(payload):
    """Turn gallery-dl message tuples into metadata records.

    Returns (records, queued, errors). Type 6 messages announce queued sub-jobs
    and are normal. Errors arrive as [-1, {"error": ..., "message": ...}].
    Media metadata may be [2, {...}] or [3, url, {...}].
    """
    records = []
    queued = False
    errors = []
    if isinstance(payload, list) and payload and isinstance(payload[0], int):
        payload = [payload]
    items = payload if isinstance(payload, list) else [payload]
    for item in items:
        if isinstance(item, dict):
            records.append(item)
            continue
        if not isinstance(item, list) or not item:
            continue
        msg_type = item[0] if isinstance(item[0], int) else None
        if msg_type == -1:
            detail = item[1] if len(item) > 1 and isinstance(item[1], dict) else {}
            message = detail.get("message") or detail.get("error") or "gallery-dl extraction failed."
            errors.append(str(message))
            continue
        if msg_type == 6:
            queued = True
            continue
        metadata = next((entry for entry in item[1:] if isinstance(entry, dict)), None)
        if metadata is None:
            continue
        # [2, metadata] is a metadata-only record (e.g. /info/). [2, "", metadata]
        # is a header message, not a media record.
        if msg_type == 2 and any(isinstance(entry, str) for entry in item[1:]):
            continue
        url = next((entry for entry in item[1:] if isinstance(entry, str) and entry.startswith(("http://", "https://"))), None)
        record = dict(metadata)
        if url:
            record.setdefault("url", url)
        records.append(record)
    return records, queued, errors


def parse_gallery_dl_output(stdout):
    """Parse gallery-dl --dump-json output.

    Handles pretty JSON arrays, JSON lines, and multiple concatenated JSON
    documents (gallery-dl prints one document per URL).
    """
    text = (stdout or "").strip()
    if not text:
        return [], False, []
    records = []
    queued = False
    errors = []
    decoder = json.JSONDecoder()
    index = 0
    while index < len(text):
        while index < len(text) and text[index].isspace():
            index += 1
        if index >= len(text):
            break
        try:
            payload, end = decoder.raw_decode(text, index)
        except json.JSONDecodeError:
            newline = text.find("\n", index)
            if newline == -1:
                break
            index = newline + 1
            continue
        found, is_queue, found_errors = _extract_message_records(payload)
        records.extend(found)
        queued = queued or is_queue
        errors.extend(found_errors)
        index = end
    return records, queued, errors


def cookie_values():
    """Optional authorized Instagram session cookies.

    Accepts a Cookie header string, a JSON object/array, or Netscape cookie
    lines. GALLERY_DL_COOKIES is preferred; GALLERY_DL_COOKIE is also supported.
    Values are never logged.
    """
    raw = ""
    for name in COOKIE_ENV_VARS:
        candidate = os.environ.get(name, "").strip()
        if candidate:
            raw = candidate
            break
    if not raw:
        return {}
    cookies = {}
    if raw.lower().startswith("cookie:"):
        raw = raw.split(":", 1)[1].strip()
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            source = parsed.get("cookies") if isinstance(parsed.get("cookies"), (dict, list)) else parsed
            if isinstance(source, list):
                parsed = source
            elif isinstance(source, dict):
                return {str(k).strip(): str(v).strip() for k, v in source.items() if str(k).strip() and v is not None}
        if isinstance(parsed, list):
            for item in parsed:
                if isinstance(item, dict) and item.get("name"):
                    value = item.get("value", "")
                    name = str(item["name"]).strip()
                    if name:
                        cookies[name] = str(value if value is not None else "").strip()
            return cookies
    except json.JSONDecodeError:
        pass
    if "\t" in raw:
        for line in raw.splitlines():
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.split("\t")
            if len(parts) >= 7 and parts[5].strip():
                cookies[parts[5].strip()] = parts[6].strip()
        if cookies:
            return cookies
    for part in raw.replace("\n", ";").split(";"):
        if "=" in part:
            name, value = part.split("=", 1)
            name = name.strip()
            if name:
                cookies[name] = value.strip().strip('"')
    return cookies


def redact_text(value):
    """Remove Instagram cookies, session IDs and tokens from diagnostic text."""
    text = str(value)
    for cookie_value in cookie_values().values():
        if cookie_value and len(cookie_value) >= 4:
            text = text.replace(cookie_value, "[redacted]")
    token = os.environ.get("GALLERY_DL_TOKEN", "").strip()
    if token:
        text = text.replace(token, "[redacted]")
    text = re.sub(r"(?i)\b(sessionid|csrftoken|ds_user_id|authorization|api_key|token)\s*[=:]\s*[^\s;|,}]+", r"\1=[redacted]", text)
    text = re.sub(r"(?i)\bBearer\s+\S+", "Bearer [redacted]", text)
    return text


def classify_provider_error(provider, detail):
    """Map provider failure text to a structured ProviderError."""
    lowered = str(detail or "").lower()
    if ("redirect to login" in lowered or "redirected to login" in lowered
            or "login wall" in lowered or "login required" in lowered
            or "login_required" in lowered or "checkpoint" in lowered
            or "challenge_required" in lowered or "please log in" in lowered
            or "logged out" in lowered):
        return ProviderError("instagram_auth_failed", f"{provider}: Instagram login wall (session rejected or expired).", 502)
    if "429" in lowered or "rate limit" in lowered or "too many requests" in lowered:
        return ProviderError("instagram_rate_limited", f"{provider}: Instagram rate limit reached (429).", 429)
    if ("only public instagram profiles" in lowered or "profile is private" in lowered
            or "private profile" in lowered or "account is private" in lowered
            or "is_private" in lowered):
        return ProviderError("instagram_profile_private", f"{provider}: profile is private.", 403)
    if "timeout" in lowered or "timed out" in lowered:
        return ProviderError("instagram_timeout", f"{provider}: extraction timed out.", 504)
    if ("profile not found" in lowered or "user not found" in lowered
            or "not found" in lowered or "does not exist" in lowered or "no user" in lowered):
        return ProviderError("instagram_profile_not_found", f"{provider}: profile was not found.", 404)
    if "401" in lowered or "unauthorized" in lowered:
        return ProviderError("instagram_auth_failed", f"{provider}: Instagram rejected the session (401).", 502)
    if "403" in lowered or "forbidden" in lowered:
        return ProviderError("instagram_access_denied", f"{provider}: Instagram denied access (403).", 403)
    cleaned = redact_text(str(detail or "")).strip().replace("\n", " ")[:220]
    return ProviderError("instagram_provider_failed", f"{provider}: {cleaned or 'extraction failed.'}", 502)


def write_cookie_file():
    cookies = cookie_values()
    if not cookies:
        return None
    handle = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    handle.write("# Netscape HTTP Cookie File\n")
    # Expiry 0 marks a session cookie, and MozillaCookieJar.load() drops those by
    # default (discard=True). A one-year expiry keeps the cookies loadable.
    expires = int(time.time()) + 31536000
    wrote = False
    for name, value in cookies.items():
        clean_name = re.sub(r"[\t\r\n]", "", str(name))
        clean_value = re.sub(r"[\t\r\n]", "", str(value))
        if not clean_name:
            continue
        handle.write(f".instagram.com\tTRUE\t/\tTRUE\t{expires}\t{clean_name}\t{clean_value}\n")
        wrote = True
    handle.close()
    if not wrote:
        try:
            os.unlink(handle.name)
        except OSError:
            pass
        return None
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
            "timestamp": iso_utc(first_value(row, "post_date", "timestamp", "date")),
            "url": post_url or f"https://www.instagram.com/p/{shortcode}/",
            "images": [],
            "childPosts": [],
            "videoUrl": None,
        })
        for media in file_rows:
            if not isinstance(media, dict):
                continue
            video_url = first_value(media, "video_url", "videoUrl")
            image_url = first_value(media, "display_url", "displayUrl", "image_url", "imageUrl")
            direct_url = first_value(media, "url", "file_url", "media_url")
            media_url = video_url or image_url or direct_url
            if not isinstance(media_url, str) or not media_url.startswith(("https://", "http://")):
                continue
            parsed_media_url = urlparse(media_url)
            # gallery-dl can place the Instagram post permalink in "url";
            # it is not a downloadable media file and must never be imported.
            # Media files live on *.cdninstagram.com, which is allowed here.
            if _is_instagram_page_host(parsed_media_url.hostname):
                continue
            extension = str(first_value(media, "extension", "file_extension") or parsed_media_url.path.rsplit(".", 1)[-1]).lower()
            media_type = str(first_value(media, "post_type", "media_type", "type") or "").lower()
            is_video = bool(video_url) or extension in VIDEO_EXTENSIONS or "video" in media_type or bool(media.get("is_video"))
            if is_video:
                post["videoUrl"] = post["videoUrl"] or media_url
                # Keep the cover image as the poster for a video or Reel.
                poster_url = image_url or first_value(media, "thumbnail_url", "thumbnail_src", "thumbnail")
                if poster_url and poster_url != media_url:
                    try:
                        poster_host = (urlparse(poster_url).hostname or "").lower()
                    except ValueError:
                        poster_host = ""
                    if poster_host and not _is_instagram_page_host(poster_host) and poster_url not in post["images"]:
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

def _gallery_dl_base_command():
    command = ["gallery-dl"]
    cookie_file = write_cookie_file()
    if cookie_file:
        command += ["--cookies", cookie_file]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if config:
        command += ["--config", config]
    else:
        # gallery-dl's default 6-12s request delay makes 30 posts exceed the
        # Worker deadline. Keep a small polite delay so extraction completes.
        delay = os.environ.get("GALLERY_DL_REQUEST_DELAY", "1-2").strip()
        if delay:
            command += ["-o", f"extractor.instagram.sleep-request={delay}"]
    return command, cookie_file


def _remove_cookie_file(cookie_file):
    if cookie_file:
        try:
            os.unlink(cookie_file)
        except OSError:
            pass


def _run_gallery_dl(command, timeout, cookie_file):
    try:
        return subprocess.run(
            command, capture_output=True, text=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise ProviderError("instagram_timeout", "gallery-dl: extraction timed out.", 504)
    finally:
        _remove_cookie_file(cookie_file)


def _gallery_dl_result_records(result):
    records, queued, errors = parse_gallery_dl_output(result.stdout)
    if errors and not records:
        raise classify_provider_error("gallery-dl", " ".join(errors))
    if result.returncode != 0 and not records:
        detail = ((result.stderr or "")[-500:]
                  or "gallery-dl could not extract this profile.")
        raise classify_provider_error("gallery-dl", detail)
    return records, queued


def _gallery_dl_profile_command(username, limit, tab):
    command, cookie_file = _gallery_dl_base_command()
    command += ["--dump-json", "--post-range", f"1-{limit}"]
    config = os.environ.get("GALLERY_DL_CONFIG", "").strip()
    if not config:
        command += [
            "-o", "extractor.instagram.include=posts,reels",
            "-o", "extractor.instagram.videos=true",
        ]
    command += [f"https://www.instagram.com/{username}/{tab}/"]
    return command, cookie_file


def gallery_dl_records(username, limit):
    if not USERNAME_RE.fullmatch(username):
        raise ProviderError("invalid_request", "Invalid Instagram username.", 400)
    # Explicit tab URLs avoid gallery-dl 1.32 only queuing the bare profile URL
    # under --dump-json. The posts grid already includes Reels, so query the
    # reels tab only when posts returned nothing (Reels-only profiles).
    timeout = int(os.environ.get("GALLERY_DL_TIMEOUT_SECONDS", "150"))
    command, cookie_file = _gallery_dl_profile_command(username, limit, "posts")
    result = _run_gallery_dl(command, timeout, cookie_file)
    records, _queued = _gallery_dl_result_records(result)
    if not records:
        command, cookie_file = _gallery_dl_profile_command(username, limit, "reels")
        result = _run_gallery_dl(command, timeout, cookie_file)
        records, _queued = _gallery_dl_result_records(result)
    if records:
        _GALLERY_PROFILE_HINT_CACHE[username.lower()] = records[:20]
    return records



def _gallery_dl_rs_base_command():
    """Build the independent Rust extractor command.

    It is anonymous by default. Existing Instagram cookies are used only when
    GALLERY_DL_RS_USE_COOKIES=true is explicitly configured on the service.
    """
    command = ["gallery-dl-rs", "--extractor", "native", "--retries", "0", "-j"]
    cookie_file = None
    if os.environ.get("GALLERY_DL_RS_USE_COOKIES", "").strip().lower() in ("1", "true", "yes"):
        cookie_file = write_cookie_file()
        if cookie_file:
            command += ["--cookies", cookie_file]
    config = os.environ.get("GALLERY_DL_RS_CONFIG", "").strip()
    if config:
        command += ["--config", config]
    return command, cookie_file


def _run_gallery_dl_rs(command, timeout, cookie_file):
    try:
        return subprocess.run(
            command, capture_output=True, text=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise ProviderError("instagram_timeout", "gallery-dl-rs: extraction timed out.", 504)
    finally:
        _remove_cookie_file(cookie_file)


def _gallery_dl_rs_result_records(result):
    records, queued, errors = parse_gallery_dl_output(result.stdout)
    if errors and not records:
        raise classify_provider_error("gallery-dl-rs", " ".join(errors))
    if result.returncode != 0 and not records:
        detail = ((result.stderr or "")[-500:]
                  or "gallery-dl-rs could not extract this profile.")
        raise classify_provider_error("gallery-dl-rs", detail)
    return records, queued


def gallery_dl_rs_records(username, limit):
    """Extract public profile posts using gallery-dl-rs, with no cookies by default."""
    if not USERNAME_RE.fullmatch(username):
        raise ProviderError("invalid_request", "Invalid Instagram username.", 400)
    timeout = int(os.environ.get(
        "GALLERY_DL_RS_TIMEOUT_SECONDS",
        os.environ.get("GALLERY_DL_TIMEOUT_SECONDS", "150")))
    records = []
    # The native extractor exposes paginated posts and reels routes separately.
    for tab in ("posts", "reels"):
        command, cookie_file = _gallery_dl_rs_base_command()
        command += ["--post-range", f"1-{limit}",
                    f"https://www.instagram.com/{username}/{tab}/"]
        result = _run_gallery_dl_rs(command, timeout, cookie_file)
        found, _queued = _gallery_dl_rs_result_records(result)
        if found:
            records.extend(found)
            break
    if records:
        _GALLERY_PROFILE_HINT_CACHE[username.lower()] = records[:20]
    return records


def instaloader_loader():
    """Build an Instaloader instance with the optional authorized cookies."""
    import instaloader

    loader = instaloader.Instaloader(quiet=True, download_pictures=False,
        download_videos=False, download_video_thumbnails=False,
        save_metadata=False, compress_json=False)
    cookies = cookie_values()
    if cookies:
        if cookies.get("csrftoken") and hasattr(loader.context, "load_session"):
            # load_session also sets the X-CSRFToken header Instaloader expects.
            loader.context.load_session("esogram", cookies)
        else:
            for name, value in cookies.items():
                loader.context._session.cookies.set(name, value, domain=".instagram.com", path="/")
    return loader


def _instaloader_profile_summary(profile, username):
    return {
        "username": getattr(profile, "username", None) or username,
        "full_name": getattr(profile, "full_name", None) or username,
        "biography": getattr(profile, "biography", None) or "",
        "profile_pic_url": getattr(profile, "profile_pic_url", None),
        "external_url": getattr(profile, "external_url", None),
        "followers": getattr(profile, "followers", 0),
        "following": getattr(profile, "followees", 0),
        "is_verified": bool(getattr(profile, "is_verified", False)),
        "is_private": bool(getattr(profile, "is_private", False)),
    }


def instaloader_records(username, limit):
    """Last-resort provider. Return the same normalized post shape as gallery-dl."""
    import instaloader

    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Invalid Instagram username.")
    loader = instaloader_loader()
    profile = instaloader.Profile.from_username(loader.context, username)
    if profile.is_private:
        raise RuntimeError("Only public Instagram profiles can be imported.")
    # Keep the profile for POST /profile so it does not fetch it a second time.
    _INSTALOADER_PROFILE_CACHE[username.lower()] = _instaloader_profile_summary(profile, username)
    posts = []
    for post in profile.get_posts():
        if len(posts) >= limit:
            break
        try:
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
            product_type = str(getattr(post, "product_type", "") or "").lower()
            path = "reel" if product_type == "clips" else "p"
            posts.append({
                "post_shortcode": post.shortcode,
                "post_id": str(post.mediaid),
                "post_caption": post.caption or "",
                "post_date": iso_utc(post.date_utc) if post.date_utc else None,
                "post_url": f"https://www.instagram.com/{path}/{post.shortcode}/",
                "product_type": product_type or None,
                "_files": media_rows,
            })
        except Exception:
            # One unreadable post must not fail the whole batch.
            continue
    return posts


def _extract_with_providers(prefix, providers):
    """Try every provider until one returns media; preserve empty successes."""
    failures = []
    empty_provider = None
    for provider, fetch in providers:
        try:
            items = fetch()
        except ProviderError as error:
            failures.append(error)
            # Do not hammer Instagram through another extractor after a 429.
            if error.code == "instagram_rate_limited":
                break
            continue
        except Exception as error:
            classified = classify_provider_error(provider, str(error)[:300])
            failures.append(classified)
            if classified.code == "instagram_rate_limited":
                break
            continue
        if items:
            return items, provider
        if empty_provider is None:
            empty_provider = provider
    if empty_provider is not None:
        return [], empty_provider
    codes = [failure.code for failure in failures]
    status = 502
    code = "instagram_provider_failed"
    for candidate_code, candidate_status in (
        ("instagram_profile_private", 403),
        ("instagram_profile_not_found", 404),
        ("instagram_rate_limited", 429),
        ("instagram_timeout", 504),
        ("instagram_auth_failed", 502),
    ):
        if candidate_code in codes:
            code, status = candidate_code, candidate_status
            break
    summary = " | ".join(failure.message for failure in failures) or "extraction failed."
    raise ProviderError(code, f"{prefix}. {summary}", status)


_INSTAGRAM_RATE_LIMIT_COOLDOWNS = {}


def extract_with_fallback(username, limit):
    key = username.lower()
    cooldown_until = _INSTAGRAM_RATE_LIMIT_COOLDOWNS.get(key, 0)
    if cooldown_until > time.time():
        remaining = max(1, int(cooldown_until - time.time()))
        raise ProviderError(
            "instagram_rate_limited",
            f"Instagram rate-limit cooldown is active for this profile ({remaining}s remaining).",
            429,
        )
    try:
        result = _extract_with_providers(
            "All extraction providers failed",
            (
                ("gallery-dl-rs", lambda: normalize_records(gallery_dl_rs_records(username, limit))[:limit]),
                ("gallery-dl", lambda: normalize_records(gallery_dl_records(username, limit))[:limit]),
                ("instaloader", lambda: normalize_records(instaloader_records(username, limit))[:limit]),
            ),
        )
        return result
    except ProviderError as error:
        if error.code == "instagram_rate_limited":
            _INSTAGRAM_RATE_LIMIT_COOLDOWNS[key] = time.time() + 600
        raise


def instaloader_profile(username):
    cached = _INSTALOADER_PROFILE_CACHE.pop(username.lower(), None)
    if cached:
        return cached
    import instaloader
    loader = instaloader_loader()
    profile = instaloader.Profile.from_username(loader.context, username)
    return _instaloader_profile_summary(profile, username)


def gallery_dl_dump(url, timeout_env="GALLERY_DL_TIMEOUT_SECONDS", timeout_default="150"):
    command, cookie_file = _gallery_dl_base_command()
    command += ["--dump-json", url]
    result = _run_gallery_dl(command, int(os.environ.get(timeout_env, timeout_default)), cookie_file)
    records, _queued = _gallery_dl_result_records(result)
    return records


def _story_media(row):
    """Return videoUrl, imageUrl, posterUrl and isVideo for one story/highlight row."""
    video_url = _public_media_url(first_value(row, "video_url", "videoUrl"))
    image_url = _public_media_url(first_value(row, "display_url", "displayUrl", "image_url", "imageUrl"))
    poster_url = _public_media_url(first_value(row, "thumbnail_url", "thumbnail_src", "thumbnail")) or image_url
    direct_url = _public_media_url(first_value(row, "url", "file_url", "media_url"))
    media_type = str(first_value(row, "post_type", "media_type", "type") or "").lower()
    extension = str(first_value(row, "extension", "file_extension") or "").lower()
    is_video = bool(video_url) or "video" in media_type or bool(row.get("is_video")) or (
        bool(direct_url) and extension in VIDEO_EXTENSIONS and not image_url)
    if is_video:
        image = image_url or poster_url
        return {
            "videoUrl": video_url or direct_url,
            "imageUrl": image,
            "posterUrl": image,
            "isVideo": True,
        }
    image = image_url or direct_url or poster_url
    return {"videoUrl": None, "imageUrl": image, "posterUrl": image, "isVideo": False}


def normalize_stories(records, username):
    """Normalize gallery-dl/instaloader story rows into one list of stories."""
    stories = {}
    order = []
    for row in records or []:
        if not isinstance(row, dict):
            continue
        file_rows = row.get("_files") if isinstance(row.get("_files"), list) else [row]
        row_id = first_value(row, "story_id", "storyId", "media_id", "post_id", "id", "pk", "post_shortcode", "shortcode")
        if not row_id and isinstance(row.get("url"), str):
            match = re.search(r"/stories/[^/]+/(\d+)", row["url"])
            row_id = match.group(1) if match else None
        taken_raw = first_value(row, "taken_at", "taken_at_timestamp", "date_utc", "post_date", "timestamp", "date")
        for media in file_rows:
            if not isinstance(media, dict):
                continue
            fields = _story_media(media if media is not row else row)
            if not fields["videoUrl"] and not fields["imageUrl"]:
                continue
            media_id = row_id or first_value(media, "media_id", "story_id", "post_shortcode", "shortcode", "id", "pk")
            if not media_id:
                continue
            key = str(media_id)
            if key in stories:
                continue
            taken = iso_utc(first_value(media, "taken_at", "taken_at_timestamp", "date_utc", "post_date", "timestamp", "date") or taken_raw)
            expires = iso_utc(first_value(row, "expires_at", "expiresAt"))
            if not expires and taken:
                taken_dt = datetime.strptime(taken, ISO_FORMAT).replace(tzinfo=timezone.utc)
                expires = (taken_dt + timedelta(hours=24)).strftime(ISO_FORMAT)
            caption = str(first_value(row, "caption", "post_caption", "description") or "").strip()[:500]
            stories[key] = {
                "storyId": key,
                "username": username,
                "mediaType": "VIDEO" if fields["isVideo"] else "IMAGE",
                "videoUrl": fields["videoUrl"],
                "imageUrl": fields["imageUrl"],
                "posterUrl": fields["posterUrl"],
                "takenAt": taken,
                "expiresAt": expires,
                "caption": caption or None,
            }
            order.append(key)
    items = [stories[key] for key in order if key in stories]
    items.sort(key=lambda item: item.get("takenAt") or "", reverse=True)
    return items


def gallery_dl_stories(username, limit):
    if not USERNAME_RE.fullmatch(username):
        raise ProviderError("invalid_request", "Invalid Instagram username.", 400)
    url = f"https://www.instagram.com/stories/{username}/"
    records = gallery_dl_dump(url, "GALLERY_DL_STORIES_TIMEOUT_SECONDS", "90")
    return normalize_stories(records, username)[:limit]


def instaloader_stories(username, limit):
    import instaloader

    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Invalid Instagram username.")
    loader = instaloader_loader()
    profile = instaloader.Profile.from_username(loader.context, username)
    if profile.is_private:
        raise RuntimeError("Only public Instagram profiles can be imported.")
    records = []
    for story in loader.get_stories(userids=[profile.userid]):
        try:
            for item in story.get_items():
                is_video = bool(getattr(item, "is_video", False))
                video_url = getattr(item, "video_url", None) if is_video else None
                display_url = getattr(item, "display_url", None) or getattr(item, "url", None)
                thumbnail = getattr(item, "thumbnail_url", None) or display_url
                date_raw = getattr(item, "date_utc", None)
                records.append({
                    "story_id": str(item.mediaid),
                    "media_type": "VIDEO" if is_video else "IMAGE",
                    "is_video": is_video,
                    "video_url": video_url,
                    "image_url": thumbnail if is_video else display_url,
                    "thumbnail_url": thumbnail,
                    "taken_at": date_raw.isoformat() if date_raw else None,
                    "caption": getattr(item, "caption", None),
                })
        except Exception:
            continue
    return normalize_stories(records, username)[:limit]


def extract_stories_with_fallback(username, limit):
    return _extract_with_providers(
        "All story providers failed",
        (
            ("gallery-dl", lambda: gallery_dl_stories(username, limit)),
            ("instaloader", lambda: instaloader_stories(username, limit)),
        ),
    )


def _highlight_id(row):
    value = first_value(row, "highlight_id", "highlightId", "highlight_pk", "highlight_reel_id", "reel_id")
    if value not in (None, ""):
        return str(value)
    for key in ("highlight_url", "highlightUrl", "post_url"):
        text = row.get(key)
        if isinstance(text, str):
            match = re.search(r"/highlights/([^/?#]+)", text)
            if match:
                return match.group(1)
    return None


def normalize_highlight_records(records, username):
    """Normalize gallery-dl/instaloader highlight rows into highlight groups."""
    grouped = {}
    order = []
    for raw in records or []:
        if not isinstance(raw, dict):
            continue
        entries = []
        if isinstance(raw.get("items"), list):
            base = {key: value for key, value in raw.items() if key != "items"}
            for item in raw["items"]:
                if isinstance(item, dict):
                    entries.append({**base, **item})
        else:
            entries.append(raw)
        for row in entries:
            file_rows = row.get("_files") if isinstance(row.get("_files"), list) else [row]
            highlight_id = _highlight_id(row) or f"{username}-highlight-{len(grouped) + 1}"
            title = first_value(row, "highlight_title", "highlightTitle", "highlight_name", "title")
            cover = _public_media_url(first_value(row, "highlight_cover", "highlightCoverUrl", "cover_image_url", "cover_url"))
            tray = first_value(row, "tray_position", "trayPosition", "highlight_position", "position", "order")
            if highlight_id not in grouped:
                grouped[highlight_id] = {
                    "highlightId": highlight_id,
                    "highlightTitle": str(title) if title else None,
                    "highlightCoverUrl": cover,
                    "trayPosition": int(tray) if str(tray or "").isdigit() else len(grouped) + 1,
                    "items": [],
                    "_ids": set(),
                }
                order.append(highlight_id)
            group = grouped[highlight_id]
            if not group["highlightTitle"] and title:
                group["highlightTitle"] = str(title)
            if not group["highlightCoverUrl"] and cover:
                group["highlightCoverUrl"] = cover
            for media in file_rows:
                if not isinstance(media, dict):
                    continue
                fields = _story_media(media if media is not row else row)
                if not fields["videoUrl"] and not fields["imageUrl"]:
                    continue
                item_id = first_value(media, "media_id", "story_id", "post_shortcode", "shortcode", "id", "pk") or \
                    first_value(row, "media_id", "story_id", "post_shortcode", "shortcode", "id", "pk")
                if not item_id:
                    continue
                item_id = str(item_id)
                if item_id in group["_ids"] or item_id == highlight_id:
                    continue
                group["_ids"].add(item_id)
                taken = iso_utc(first_value(media, "taken_at", "taken_at_timestamp", "date_utc", "post_date", "timestamp", "date"))
                caption = str(first_value(media, "caption", "post_caption", "description") or "").strip()[:500]
                group["items"].append({
                    "mediaId": item_id,
                    "mediaType": "VIDEO" if fields["isVideo"] else "IMAGE",
                    "videoUrl": fields["videoUrl"],
                    "imageUrl": fields["imageUrl"],
                    "posterUrl": fields["posterUrl"],
                    "thumbnailUrl": fields["posterUrl"],
                    "takenAt": taken,
                    "caption": caption or None,
                    "position": len(group["items"]) + 1,
                })
    output = []
    for highlight_id in order:
        group = grouped[highlight_id]
        items = group.pop("items")
        group.pop("_ids", None)
        if not items:
            continue
        for index, item in enumerate(items, 1):
            item["position"] = index
        if not group.get("highlightCoverUrl"):
            group["highlightCoverUrl"] = next(
                (item["posterUrl"] or item["imageUrl"] for item in items if item["posterUrl"] or item["imageUrl"]), None)
        group["highlightTitle"] = group["highlightTitle"] or "Highlights"
        group["items"] = items
        output.append(group)
    return output


def gallery_dl_highlights(username):
    if not USERNAME_RE.fullmatch(username):
        raise ProviderError("invalid_request", "Invalid Instagram username.", 400)
    url = f"https://www.instagram.com/{username}/highlights/"
    records = gallery_dl_dump(url, "GALLERY_DL_STORIES_TIMEOUT_SECONDS", "120")
    return normalize_highlight_records(records, username)


def instaloader_highlights(username):
    import instaloader

    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Invalid Instagram username.")
    loader = instaloader_loader()
    profile = instaloader.Profile.from_username(loader.context, username)
    if profile.is_private:
        raise RuntimeError("Only public Instagram profiles can be imported.")
    highlights = []
    for index, highlight in enumerate(profile.get_highlights()):
        try:
            highlight_id = str(
                getattr(highlight, "unique_id", None) or getattr(highlight, "shortcode", None)
                or getattr(highlight, "reel_id", None) or f"{username}-{index + 1}"
            )
            items = []
            for item_index, item in enumerate(highlight.get_items()):
                is_video = bool(getattr(item, "is_video", False))
                video_url = _public_media_url(getattr(item, "video_url", None)) if is_video else None
                display_url = _public_media_url(getattr(item, "display_url", None) or getattr(item, "url", None))
                thumbnail = _public_media_url(getattr(item, "thumbnail_url", None)) or display_url
                date_raw = getattr(item, "date_utc", None)
                items.append({
                    "mediaId": str(item.mediaid),
                    "mediaType": "VIDEO" if is_video else "IMAGE",
                    "videoUrl": video_url,
                    "imageUrl": thumbnail if is_video else display_url,
                    "posterUrl": thumbnail,
                    "thumbnailUrl": thumbnail,
                    "takenAt": iso_utc(date_raw.isoformat() if date_raw else None),
                    "caption": getattr(item, "caption", None),
                    "position": item_index + 1,
                })
            if not items:
                continue
            highlights.append({
                "highlightId": highlight_id,
                "highlightTitle": getattr(highlight, "title", None) or "Highlights",
                "highlightCoverUrl": _public_media_url(getattr(highlight, "cover_url", None)) or items[0]["posterUrl"],
                "trayPosition": index + 1,
                "items": items,
            })
        except Exception:
            continue
    return highlights


def extract_highlights_with_fallback(username):
    return _extract_with_providers(
        "All highlight providers failed",
        (
            ("gallery-dl", lambda: gallery_dl_highlights(username)),
            ("instaloader", lambda: instaloader_highlights(username)),
        ),
    )


def extract(username, limit):
    return normalize_records(gallery_dl_records(username, limit))[:limit]


def gallery_dl_info(username):
    if not USERNAME_RE.fullmatch(username):
        raise ProviderError("invalid_request", "Invalid Instagram username.", 400)
    url = f"https://www.instagram.com/{username}/info/"
    command, cookie_file = _gallery_dl_base_command()
    command += ["--dump-json", url]
    result = _run_gallery_dl(command, int(os.environ.get("GALLERY_DL_PROFILE_TIMEOUT_SECONDS", "20")), cookie_file)
    try:
        rows, _queued = _gallery_dl_result_records(result)
    except ProviderError:
        return []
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

    profile_pic = _public_media_url(owner_value(
        "profile_pic_url_hd", "profile_pic_url", "owner_profile_picture", "profile_picture"))
    if not profile_pic:
        for row in records:
            if not isinstance(row, dict):
                continue
            hd = row.get("hd_profile_pic_url_info")
            if isinstance(hd, dict):
                profile_pic = _public_media_url(hd.get("url"))
                if profile_pic:
                    break
    followers = owner_value("follower_count", "followers", "followers_count", "count_followed", "owner_followers")
    following = owner_value("following_count", "following", "count_follow", "owner_following")
    return {
        "username": username,
        "full_name": owner_value("full_name", "fullname", "owner_fullname", "owner_full_name", "fullName") or username,
        "biography": owner_value("biography", "owner_biography", "bio") or "",
        "profile_pic_url": profile_pic,
        "external_url": owner_value("external_url", "owner_external_url", "externalUrl"),
        "followers": int(followers) if str(followers or "").isdigit() else (followers or 0),
        "following": int(following) if str(following or "").isdigit() else (following or 0),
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
                "providers": ["gallery-dl-rs", "gallery-dl", "instaloader"],
                "endpoints": ["/extract", "/profile", "/stories", "/highlights"],
                "cookies": bool(cookie_values()),
                "config": bool(os.environ.get("GALLERY_DL_CONFIG", "").strip()),
            })
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        request_path = urlparse(self.path).path
        if request_path not in ("/extract", "/profile", "/stories", "/highlights"):
            self.send_json(404, {"error": "not_found", "code": "not_found"})
            return
        expected = os.environ.get("GALLERY_DL_TOKEN", "")
        supplied = self.headers.get("authorization", "")
        if not expected or not hmac.compare_digest(supplied, f"Bearer {expected}"):
            self.send_json(401, {"error": "unauthorized", "code": "unauthorized"})
            return
        try:
            try:
                size = int(self.headers.get("content-length", "0"))
            except (TypeError, ValueError):
                size = 0
            if size < 2 or size > 4096:
                self.send_json(400, {"error": "Invalid request body.", "code": "invalid_request"})
                return
            try:
                body = json.loads(self.rfile.read(size))
            except (json.JSONDecodeError, UnicodeDecodeError):
                self.send_json(400, {"error": "Request body must be valid JSON.", "code": "invalid_json"})
                return
            if not isinstance(body, dict):
                self.send_json(400, {"error": "Send a JSON object.", "code": "invalid_request"})
                return
            username = str(body.get("username", "")).strip().lstrip("@")
            if not USERNAME_RE.fullmatch(username):
                self.send_json(400, {"error": "Invalid Instagram username.", "code": "invalid_request"})
                return
            try:
                limit = max(1, min(200, int(body.get("limit", 100))))
            except (TypeError, ValueError):
                self.send_json(400, {"error": "Invalid limit.", "code": "invalid_request"})
                return
            if request_path == "/stories":
                items, provider = extract_stories_with_fallback(username, min(limit, 50))
                self.send_json(200, {"stories": items, "count": len(items), "provider": provider})
                return
            if request_path == "/highlights":
                highlights, provider = extract_highlights_with_fallback(username)
                self.send_json(200, {"highlights": highlights, "count": len(highlights), "provider": provider})
                return
            items, provider = extract_with_fallback(username, limit)
            if request_path == "/profile":
                if provider == "instaloader":
                    try:
                        profile = instaloader_profile(username)
                    except Exception:
                        profile = profile_from_records(username, [])
                else:
                    # The profile metadata call is a best-effort enrichment. A
                    # slow /info/ request must not discard already extracted posts.
                    try:
                        info_records = gallery_dl_info(username)
                    except Exception:
                        info_records = []
                    if not info_records:
                        info_records = _GALLERY_PROFILE_HINT_CACHE.pop(username.lower(), [])
                    profile = profile_from_records(username, info_records)
                if profile.get("is_private"):
                    self.send_json(403, {"error": "Only public Instagram profiles can be imported.", "code": "instagram_profile_private"})
                    return
                self.send_json(200, {"profile": profile, "posts": items, "count": len(items), "provider": provider})
            else:
                self.send_json(200, {"items": items, "count": len(items), "provider": provider})
        except ProviderError as error:
            message = redact_text(error.message)[:800]
            sys.stderr.write("extraction error code=%s status=%s\n" % (error.code, error.status))
            self.send_json(error.status, {"error": message, "code": error.code})
        except subprocess.TimeoutExpired:
            self.send_json(504, {"error": "gallery-dl: extraction timed out.", "code": "instagram_timeout"})
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            self.send_json(400, {"error": redact_text(str(error))[:200], "code": "invalid_request"})
        except Exception as error:
            sys.stderr.write("unexpected extraction error type=%s detail=%s\n" % (
                type(error).__name__, redact_text(str(error))[:200].replace("\n", " ")))
            self.send_json(500, {"error": "Extractor failed unexpectedly.", "code": "internal_error"})

    def log_message(self, fmt, *args):
        # Do not log request bodies, tokens, or Instagram cookie material.
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    if not os.environ.get("GALLERY_DL_TOKEN"):
        raise SystemExit("GALLERY_DL_TOKEN must be set before the service starts.")
    port = int(os.environ.get("PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
