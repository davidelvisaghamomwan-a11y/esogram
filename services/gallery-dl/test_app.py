import json
import os
import subprocess
import threading
import unittest
import urllib.error
import urllib.request
from http.cookiejar import MozillaCookieJar
from unittest.mock import patch

import app
from app import (
    ProviderError,
    cookie_values,
    extract_stories_with_fallback,
    extract_with_fallback,
    gallery_dl_records,
    normalize_records,
    parse_gallery_dl_output,
    redact_text,
    write_cookie_file,
)


class NormalizeGalleryDlTests(unittest.TestCase):
    def test_groups_carousel_images_by_shortcode(self):
        rows = [
            {"post_shortcode": "ABC123", "post_id": "1", "post_caption": "hello", "url": "https://cdn.example/a.jpg", "extension": "jpg"},
            {"post_shortcode": "ABC123", "post_id": "1", "post_caption": "hello", "url": "https://cdn.example/b.jpg", "extension": "jpg"},
        ]
        posts = normalize_records(rows)
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["shortCode"], "ABC123")
        self.assertEqual(posts[0]["productType"], "carousel_container")
        self.assertEqual(posts[0]["images"], ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"])

    def test_reads_gallery_dl_nested_files_array(self):
        posts = normalize_records([{
            "post_shortcode": "SIDE456",
            "post_id": "2",
            "description": "carousel caption",
            "post_url": "https://www.instagram.com/p/SIDE456/",
            "_files": [
                {"display_url": "https://cdn.example/one.jpg", "video_url": None},
                {"display_url": "https://cdn.example/two.jpg", "video_url": None},
            ],
        }])
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["caption"], "carousel caption")
        self.assertEqual(posts[0]["images"], ["https://cdn.example/one.jpg", "https://cdn.example/two.jpg"])

    def test_maps_video_as_video_url(self):
        posts = normalize_records([
            {"post_shortcode": "REEL9", "post_url": "https://www.instagram.com/reel/REEL9/", "url": "https://cdn.example/reel.mp4", "extension": "mp4"}
        ])
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["videoUrl"], "https://cdn.example/reel.mp4")
        self.assertEqual(posts[0]["productType"], "clips")

    def test_ignores_records_without_shortcode_or_direct_media_url(self):
        posts = normalize_records([
            {"url": "https://cdn.example/no-post.jpg"},
            {"post_shortcode": "NOFILE", "url": "https://www.instagram.com/p/NOFILE/"},
        ])
        self.assertEqual(posts, [])

    def test_accepts_cdninstagram_media_and_rejects_instagram_page_links(self):
        posts = normalize_records([
            {
                "post_shortcode": "CDN1", "post_url": "https://www.instagram.com/reel/CDN1/",
                "url": "https://scontent-fra3-1.cdninstagram.com/v/t51/clip.mp4", "extension": "mp4",
            },
            {
                "post_shortcode": "BAD1", "post_url": "https://www.instagram.com/p/BAD1/",
                "url": "https://www.instagram.com/p/BAD1/",
            },
        ])
        self.assertEqual([post["shortCode"] for post in posts], ["CDN1"])
        self.assertEqual(posts[0]["videoUrl"], "https://scontent-fra3-1.cdninstagram.com/v/t51/clip.mp4")
        self.assertEqual(posts[0]["productType"], "clips")



    def test_parses_pretty_gallery_dl_message_array(self):
        import json
        output = json.dumps([
            [2, "", {"post_shortcode": "CAR1", "post_id": "9", "description": "two slides"}],
            [3, "https://cdn.example/one.jpg", {
                "post_shortcode": "CAR1", "post_id": "9", "post_url": "https://www.instagram.com/p/CAR1/",
                "description": "two slides", "display_url": "https://cdn.example/one.jpg", "video_url": None, "extension": "jpg",
            }],
            [3, "https://cdn.example/two.jpg", {
                "post_shortcode": "CAR1", "post_id": "9", "post_url": "https://www.instagram.com/p/CAR1/",
                "description": "two slides", "display_url": "https://cdn.example/two.jpg", "video_url": None, "extension": "jpg",
            }],
        ], indent=2)
        records, queued, errors = parse_gallery_dl_output(output)
        self.assertFalse(queued)
        self.assertEqual(errors, [])
        self.assertEqual(len(records), 2)
        posts = normalize_records(records)
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["productType"], "carousel_container")
        self.assertEqual(posts[0]["images"], ["https://cdn.example/one.jpg", "https://cdn.example/two.jpg"])

    def test_parses_json_lines_output_too(self):
        import json
        output = "\n".join([
            json.dumps([3, "https://cdn.example/a.jpg", {"post_shortcode": "LINE1", "display_url": "https://cdn.example/a.jpg"}]),
            json.dumps([3, "https://cdn.example/b.jpg", {"post_shortcode": "LINE1", "display_url": "https://cdn.example/b.jpg"}]),
        ])
        records, _, _ = parse_gallery_dl_output(output)
        posts = normalize_records(records)
        self.assertEqual(len(posts), 1)
        self.assertEqual(len(posts[0]["images"]), 2)

    def test_parses_multiple_concatenated_json_documents(self):
        import json as _json
        first = _json.dumps([
            [2, {"post_shortcode": "DOC1", "post_url": "https://www.instagram.com/p/DOC1/"}],
            [3, "https://scontent.cdninstagram.com/a.jpg", {"post_shortcode": "DOC1", "post_url": "https://www.instagram.com/p/DOC1/", "display_url": "https://scontent.cdninstagram.com/a.jpg"}],
        ], indent=2)
        second = _json.dumps([
            [3, "https://scontent.cdninstagram.com/b.mp4", {"post_shortcode": "DOC2", "post_url": "https://www.instagram.com/reel/DOC2/", "video_url": "https://scontent.cdninstagram.com/b.mp4"}],
        ], indent=2)
        records, _, errors = parse_gallery_dl_output(first + "\n" + second)
        self.assertEqual(errors, [])
        posts = normalize_records(records)
        self.assertEqual(sorted(post["shortCode"] for post in posts), ["DOC1", "DOC2"])

    def test_parses_info_metadata_record(self):
        output = json.dumps([[2, {"username": "nasa", "full_name": "NASA", "follower_count": 5}]])
        records, _, errors = parse_gallery_dl_output(output)
        self.assertEqual(errors, [])
        self.assertEqual(len(records), 1)
        self.assertEqual(app.profile_from_records("nasa", records)["full_name"], "NASA")

    def test_queue_messages_are_not_login_walls(self):
        output = '[[6, "https://www.instagram.com/nasa/posts/", {"category": "instagram", "subcategory": "user"}]]'
        records, queued, errors = parse_gallery_dl_output(output)
        self.assertEqual(records, [])
        self.assertTrue(queued)
        self.assertEqual(errors, [])

    def test_detects_real_login_wall_error_message(self):
        output = json.dumps([[-1, {
            "error": "AbortExtraction",
            "message": "HTTP redirect to login page (https://www.instagram.com/accounts/login/)",
        }]])
        records, queued, errors = parse_gallery_dl_output(output)
        self.assertEqual(records, [])
        self.assertFalse(queued)
        self.assertEqual(len(errors), 1)
        self.assertIn("login page", errors[0])

    def test_malformed_output_is_ignored(self):
        records, queued, errors = parse_gallery_dl_output("not json at all")
        self.assertEqual((records, queued, errors), ([], False, []))

    def test_video_keeps_poster_image(self):
        posts = normalize_records([{
            "post_shortcode": "REEL5", "post_url": "https://www.instagram.com/reel/REEL5/",
            "display_url": "https://cdn.example/poster.jpg", "video_url": "https://cdn.example/video.mp4",
        }])
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["videoUrl"], "https://cdn.example/video.mp4")
        self.assertEqual(posts[0]["displayUrl"], "https://cdn.example/poster.jpg")
        self.assertEqual(posts[0]["productType"], "clips")

    def test_cookie_env_accepts_header_and_json(self):
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=abc; csrftoken=xyz"}, clear=True):
            self.assertEqual(cookie_values(), {"sessionid": "abc", "csrftoken": "xyz"})
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": '[{"name":"sessionid","value":"abc"}]'}, clear=True):
            self.assertEqual(cookie_values(), {"sessionid": "abc"})
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": '{"sessionid":"abc","csrftoken":"xyz"}'}, clear=True):
            self.assertEqual(cookie_values(), {"sessionid": "abc", "csrftoken": "xyz"})
        with patch.dict("os.environ", {"GALLERY_DL_COOKIE": "Cookie: sessionid=abc; csrftoken=xyz"}, clear=True):
            self.assertEqual(cookie_values(), {"sessionid": "abc", "csrftoken": "xyz"})
        with patch.dict("os.environ", {
            "GALLERY_DL_COOKIES": ".instagram.com\tTRUE\t/\tTRUE\t1799999999\tsessionid\tabc\n",
        }, clear=True):
            self.assertEqual(cookie_values(), {"sessionid": "abc"})

    def test_redact_text_hides_cookie_and_token_values(self):
        with patch.dict("os.environ", {
            "GALLERY_DL_COOKIES": "sessionid=super-secret-session; csrftoken=csrf-secret",
            "GALLERY_DL_TOKEN": "service-token-secret",
        }, clear=True):
            cleaned = redact_text("sessionid=super-secret-session token=service-token-secret csrftoken=csrf-secret")
            self.assertNotIn("super-secret-session", cleaned)
            self.assertNotIn("service-token-secret", cleaned)
            self.assertNotIn("csrf-secret", cleaned)

    def test_cookie_file_is_not_dropped_as_session_cookie(self):
        # Expiry 0 marks a session cookie, which MozillaCookieJar.load() drops
        # unless ignore_discard is set. Load with the default flags.
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=abc; csrftoken=xyz"}, clear=False):
            path = write_cookie_file()
        try:
            jar = MozillaCookieJar()
            jar.load(path)
            self.assertEqual(sorted(cookie.name for cookie in jar), ["csrftoken", "sessionid"])
        finally:
            os.unlink(path)

    @patch("app.subprocess.run")
    def test_login_wall_raises_clear_error(self, run):
        run.return_value.returncode = 0
        run.return_value.stderr = ""
        run.return_value.stdout = json.dumps([[-1, {
            "error": "AbortExtraction",
            "message": "HTTP redirect to login page (https://www.instagram.com/accounts/login/)",
        }]])
        with self.assertRaisesRegex(ProviderError, "login wall") as caught:
            gallery_dl_records("nasa", 3)
        self.assertEqual(caught.exception.status, 502)
        self.assertEqual(caught.exception.code, "instagram_auth_failed")

    @patch("app.subprocess.run")
    def test_queue_only_output_returns_empty_not_login_wall(self, run):
        run.return_value.returncode = 0
        run.return_value.stderr = ""
        run.return_value.stdout = '[[6, "https://www.instagram.com/nasa/posts/", {"category": "instagram"}]]'
        self.assertEqual(gallery_dl_records("nasa", 3), [])

    @patch("app.subprocess.run", side_effect=subprocess.TimeoutExpired(cmd="gallery-dl", timeout=1))
    def test_gallery_dl_timeout_maps_to_504(self, _run):
        with self.assertRaises(ProviderError) as caught:
            gallery_dl_records("nasa", 3)
        self.assertEqual(caught.exception.status, 504)
        self.assertEqual(caught.exception.code, "instagram_timeout")

    @patch("app.instaloader_records")
    @patch("app.gallery_dl_records", return_value=[])
    def test_empty_gallery_result_falls_back_to_instaloader(self, _gallery, instaloader):
        instaloader.return_value = [{
            "post_shortcode": "FALLBACK1",
            "post_url": "https://www.instagram.com/p/FALLBACK1/",
            "_files": [{"display_url": "https://scontent.cdninstagram.com/fallback.jpg"}],
        }]
        items, provider = extract_with_fallback("public_profile", 10)
        self.assertEqual(provider, "instaloader")
        self.assertEqual(items[0]["shortCode"], "FALLBACK1")

    @patch("app.instaloader_records", return_value=[])
    @patch("app.gallery_dl_records", return_value=[])
    def test_empty_results_are_a_successful_empty_answer(self, _gallery, _instaloader):
        items, provider = extract_with_fallback("public_profile", 10)
        self.assertEqual(items, [])
        self.assertEqual(provider, "gallery-dl")

    @patch("app.instaloader_records")
    @patch("app.gallery_dl_records", side_effect=RuntimeError("gallery blocked"))
    def test_falls_back_to_instaloader_when_gallery_dl_fails(self, _gallery, instaloader):
        instaloader.return_value = [{
            "post_shortcode": "LAST123",
            "post_url": "https://www.instagram.com/p/LAST123/",
            "_files": [{"display_url": "https://cdn.example/fallback.jpg"}],
        }]
        items, provider = extract_with_fallback("public_profile", 10)
        self.assertEqual(provider, "instaloader")
        self.assertEqual(items[0]["shortCode"], "LAST123")

    @patch("app.instaloader_records", side_effect=RuntimeError("Instagram blocked"))
    @patch("app.gallery_dl_records", side_effect=RuntimeError("gallery blocked"))
    def test_reports_both_provider_failures(self, _gallery, _instaloader):
        with self.assertRaisesRegex(RuntimeError, "All extraction providers failed"):
            extract_with_fallback("public_profile", 10)

    def test_normalizes_post_dates_to_utc_iso(self):
        posts = normalize_records([
            {"post_shortcode": "D1", "post_date": "2026-10-02T12:34:56+02:00", "url": "https://cdn.example/a.jpg"},
            {"post_shortcode": "D2", "post_date": 1790900000, "url": "https://cdn.example/b.jpg"},
        ])
        dates = {post["shortCode"]: post["timestamp"] for post in posts}
        self.assertEqual(dates["D1"], "2026-10-02T10:34:56Z")
        self.assertRegex(dates["D2"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")

    def test_video_poster_uses_thumbnail_fallback(self):
        posts = normalize_records([{
            "post_shortcode": "REELT",
            "post_url": "https://www.instagram.com/reel/REELT/",
            "url": "https://cdn.example/video.mp4",
            "extension": "mp4",
            "thumbnail_url": "https://cdn.example/thumb.jpg",
        }])
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["videoUrl"], "https://cdn.example/video.mp4")
        self.assertEqual(posts[0]["displayUrl"], "https://cdn.example/thumb.jpg")

    @patch("app.subprocess.run")
    def test_gallery_dl_records_includes_reels_when_config_unset(self, run):
        import json
        run.return_value.returncode = 0
        run.return_value.stderr = ""
        run.return_value.stdout = json.dumps([
            [3, "https://cdn.example/a.jpg", {"post_shortcode": "P1", "display_url": "https://cdn.example/a.jpg"}],
        ])
        with patch.dict("os.environ", {}, clear=True):
            gallery_dl_records("nasa", 3)
        command = run.call_args[0][0]
        self.assertIn("extractor.instagram.include=posts,reels", command)
        self.assertIn("extractor.instagram.videos=true", command)
        self.assertTrue(any("sleep-request=" in item for item in command))
        self.assertTrue(any(item.endswith("/nasa/posts/") for item in command))
        self.assertFalse(any(item.endswith("/nasa/reels/") for item in command))

    @patch("app.subprocess.run")
    def test_reels_tab_runs_only_when_posts_are_empty(self, run):
        empty = subprocess.CompletedProcess([], 0, stdout="[]", stderr="")
        reels = subprocess.CompletedProcess([], 0, stdout=json.dumps([
            [3, "https://scontent.cdninstagram.com/r.mp4", {
                "post_shortcode": "REELONLY", "post_url": "https://www.instagram.com/reel/REELONLY/",
                "video_url": "https://scontent.cdninstagram.com/r.mp4",
            }],
        ]), stderr="")
        run.side_effect = [empty, reels]
        with patch.dict("os.environ", {}, clear=True):
            records = gallery_dl_records("nasa", 3)
        self.assertEqual(len(records), 1)
        self.assertEqual(run.call_count, 2)
        self.assertTrue(any(item.endswith("/nasa/posts/") for item in run.call_args_list[0][0][0]))
        self.assertTrue(any(item.endswith("/nasa/reels/") for item in run.call_args_list[1][0][0]))


class _FakeCookies:
    def __init__(self):
        self.items = []

    def set(self, name, value, domain=None, path=None):
        self.items.append((name, value))


class _FakeSession:
    def __init__(self):
        self.cookies = _FakeCookies()


class _FakeContext:
    def __init__(self):
        self._session = _FakeSession()


class _FakeLoader:
    instances = []

    def __init__(self, **kwargs):
        self.context = _FakeContext()
        _FakeLoader.instances.append(self)


class _BadPost:
    @property
    def typename(self):
        raise RuntimeError("broken post")


class _FakePost:
    typename = "GraphImage"

    def __init__(self, shortcode, product_type=""):
        from datetime import datetime
        self.shortcode = shortcode
        self.mediaid = shortcode
        self.caption = "caption"
        self.date_utc = datetime(2026, 10, 2, 10, 0, 0)
        self.product_type = product_type
        self.is_video = True
        self.video_url = "https://cdn.example/video.mp4"
        self.url = "https://cdn.example/poster.jpg"


class InstaloaderTests(unittest.TestCase):
    def _fake_module(self, posts):
        import types

        class _Profile:
            username = "nasa"
            full_name = "NASA"
            biography = "bio"
            profile_pic_url = "https://cdn.example/pic.jpg"
            external_url = None
            followers = 10
            followees = 2
            is_verified = True
            is_private = False
            userid = "1"

            @classmethod
            def from_username(cls, context, username):
                return cls()

            def get_posts(self):
                return iter(posts)

        return types.SimpleNamespace(Instaloader=_FakeLoader, Profile=_Profile)

    def test_clips_use_reel_url_and_bad_post_is_skipped(self):
        import app
        fake = self._fake_module([_FakePost("CLIP1", "clips"), _BadPost()])
        _FakeLoader.instances = []
        app._INSTALOADER_PROFILE_CACHE.clear()
        with patch.dict("sys.modules", {"instaloader": fake}), \
             patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=abc"}, clear=True):
            records = app.instaloader_records("nasa", 5)
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["post_url"], "https://www.instagram.com/reel/CLIP1/")
            self.assertEqual(records[0]["post_date"], "2026-10-02T10:00:00Z")
            self.assertIn(("sessionid", "abc"), _FakeLoader.instances[0].context._session.cookies.items)
            # POST /profile reuses the profile fetched above instead of a second login request.
            profile = app.instaloader_profile("nasa")
            self.assertEqual(profile["username"], "nasa")
            self.assertEqual(profile["followers"], 10)
            self.assertEqual(len(_FakeLoader.instances), 1)

    def test_profile_loads_cookies_when_not_cached(self):
        import app
        fake = self._fake_module([])
        _FakeLoader.instances = []
        app._INSTALOADER_PROFILE_CACHE.clear()
        with patch.dict("sys.modules", {"instaloader": fake}), \
             patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=xyz"}, clear=True):
            profile = app.instaloader_profile("nasa")
            self.assertEqual(profile["username"], "nasa")
            self.assertIn(("sessionid", "xyz"), _FakeLoader.instances[0].context._session.cookies.items)


class StoryHighlightTests(unittest.TestCase):
    def test_normalize_stories_dates_in_utc_and_expiry(self):
        from app import normalize_stories
        items = normalize_stories([{
            "story_id": "123",
            "taken_at": "2026-12-24T22:30:00+02:00",
            "display_url": "https://cdn.example/s.jpg",
        }], "nasa")
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["storyId"], "123")
        self.assertEqual(items[0]["takenAt"], "2026-12-24T20:30:00Z")
        self.assertEqual(items[0]["expiresAt"], "2026-12-25T20:30:00Z")
        self.assertEqual(items[0]["mediaType"], "IMAGE")

    def test_normalize_highlights_matches_worker_shape(self):
        from app import normalize_highlight_records
        rows = [
            {"highlight_id": "hl1", "highlight_title": "Trip", "tray_position": "2",
             "taken_at": "2026-10-03T01:00:00+02:00", "shortcode": "M1",
             "display_url": "https://cdn.example/1.jpg"},
            {"highlight_id": "hl1", "highlight_title": "Trip",
             "taken_at": "2026-10-04T00:00:00Z", "shortcode": "M2",
             "video_url": "https://cdn.example/2.mp4", "thumbnail_url": "https://cdn.example/2.jpg"},
        ]
        groups = normalize_highlight_records(rows, "nasa")
        self.assertEqual(len(groups), 1)
        group = groups[0]
        self.assertEqual(group["highlightId"], "hl1")
        self.assertEqual(group["highlightTitle"], "Trip")
        self.assertEqual(group["trayPosition"], 2)
        self.assertEqual([item["mediaId"] for item in group["items"]], ["M1", "M2"])
        self.assertEqual(group["items"][0]["takenAt"], "2026-10-02T23:00:00Z")
        self.assertEqual(group["items"][1]["mediaType"], "VIDEO")
        self.assertEqual(group["highlightCoverUrl"], "https://cdn.example/1.jpg")

    @patch("app.gallery_dl_stories")
    def test_story_fallback_reports_provider(self, gallery):
        gallery.return_value = [{"storyId": "1", "mediaType": "IMAGE", "imageUrl": "https://cdn.example/s.jpg"}]
        items, provider = extract_stories_with_fallback("nasa", 5)
        self.assertEqual(provider, "gallery-dl")
        self.assertEqual(items[0]["storyId"], "1")


class _EndpointServer:
    def __init__(self):
        from http.server import ThreadingHTTPServer
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def post(self, path, body=None, token="test-token", raw=None):
        data = raw if raw is not None else json.dumps(body).encode()
        headers = {"content-type": "application/json"}
        if token is not None:
            headers["authorization"] = f"Bearer {token}"
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data, method="POST", headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read().decode())
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read().decode())

    def close(self):
        self.server.shutdown()
        self.server.server_close()


_SAMPLE_POST = {
    "shortCode": "CDN1", "id": "1", "type": "Image", "productType": "image",
    "caption": "hello", "timestamp": "2026-12-20T10:00:00Z",
    "url": "https://www.instagram.com/p/CDN1/",
    "displayUrl": "https://scontent.cdninstagram.com/a.jpg",
    "images": ["https://scontent.cdninstagram.com/a.jpg"],
    "childPosts": [{"type": "image", "displayUrl": "https://scontent.cdninstagram.com/a.jpg"}],
}
_SAMPLE_STORY = {
    "storyId": "123", "username": "nasa", "mediaType": "IMAGE",
    "imageUrl": "https://scontent.cdninstagram.com/story.jpg",
    "posterUrl": "https://scontent.cdninstagram.com/story.jpg",
    "takenAt": "2026-12-25T10:00:00Z", "expiresAt": "2026-12-26T10:00:00Z",
}


class EndpointTests(unittest.TestCase):
    def setUp(self):
        app._INSTAGRAM_RATE_LIMIT_COOLDOWNS.clear()
        self.env = patch.dict("os.environ", {"GALLERY_DL_TOKEN": "test-token"}, clear=True)
        self.env.start()
        self.server = _EndpointServer()

    def tearDown(self):
        self.server.close()
        self.env.stop()

    def test_profile_success_returns_profile_and_posts(self):
        profile_rows = [{
            "username": "nasa", "full_name": "NASA", "biography": "Space",
            "profile_pic_url": "https://scontent.cdninstagram.com/pic.jpg",
            "follower_count": 42, "following_count": 3, "is_verified": True,
        }]
        with patch("app.extract_with_fallback", return_value=([_SAMPLE_POST], "gallery-dl")), \
             patch("app.gallery_dl_info", return_value=profile_rows):
            status, payload = self.server.post("/profile", {"username": "nasa", "limit": 5})
        self.assertEqual(status, 200)
        self.assertEqual(payload["provider"], "gallery-dl")
        self.assertEqual(payload["posts"][0]["shortCode"], "CDN1")
        self.assertEqual(payload["profile"]["full_name"], "NASA")
        self.assertEqual(payload["profile"]["followers"], 42)
        self.assertEqual(payload["profile"]["profile_pic_url"], "https://scontent.cdninstagram.com/pic.jpg")

    def test_stories_success_returns_story_list(self):
        with patch("app.extract_stories_with_fallback", return_value=([_SAMPLE_STORY], "gallery-dl")):
            status, payload = self.server.post("/stories", {"username": "nasa"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["provider"], "gallery-dl")
        self.assertEqual(payload["count"], 1)
        self.assertEqual(payload["stories"][0]["storyId"], "123")

    def test_authentication_failure_returns_structured_error(self):
        with patch("app.gallery_dl_records", side_effect=RuntimeError("HTTP redirect to login page")), \
             patch("app.instaloader_records", side_effect=RuntimeError("Redirected to login page")):
            status, payload = self.server.post("/profile", {"username": "nasa"})
        self.assertEqual(status, 502)
        self.assertEqual(payload["code"], "instagram_auth_failed")
        self.assertIn("login wall", payload["error"])

    def test_bad_or_missing_bearer_token_returns_401(self):
        status, payload = self.server.post("/profile", {"username": "nasa"}, token=None)
        self.assertEqual(status, 401)
        self.assertEqual(payload["code"], "unauthorized")
        status, payload = self.server.post("/profile", {"username": "nasa"}, token="wrong")
        self.assertEqual(status, 401)

    def test_rate_limit_returns_429(self):
        with patch("app.gallery_dl_records", side_effect=RuntimeError("429 Too Many Requests")), \
             patch("app.instaloader_records", side_effect=RuntimeError("429 Too Many Requests")):
            status, payload = self.server.post("/profile", {"username": "nasa"})
        self.assertEqual(status, 429)
        self.assertEqual(payload["code"], "instagram_rate_limited")
        self.assertIn("rate limit", payload["error"])

    def test_empty_extraction_returns_200_with_empty_lists(self):
        with patch("app.extract_with_fallback", return_value=([], "gallery-dl")), \
             patch("app.gallery_dl_info", return_value=[]):
            status, payload = self.server.post("/profile", {"username": "nasa"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["posts"], [])
        self.assertEqual(payload["count"], 0)
        self.assertEqual(payload["provider"], "gallery-dl")
        self.assertEqual(payload["profile"]["username"], "nasa")
        with patch("app.extract_stories_with_fallback", return_value=([], "gallery-dl")):
            status, payload = self.server.post("/stories", {"username": "nasa"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["stories"], [])
        self.assertEqual(payload["count"], 0)

    def test_timeout_returns_504(self):
        timeout = ProviderError("instagram_timeout", "gallery-dl: extraction timed out.", 504)
        with patch("app.gallery_dl_records", side_effect=timeout), \
             patch("app.instaloader_records", side_effect=timeout):
            status, payload = self.server.post("/profile", {"username": "nasa"})
        self.assertEqual(status, 504)
        self.assertEqual(payload["code"], "instagram_timeout")

    def test_private_profile_returns_403(self):
        private = ProviderError("instagram_profile_private", "instaloader: profile is private.", 403)
        with patch("app.gallery_dl_records", side_effect=private), \
             patch("app.instaloader_records", side_effect=private):
            status, payload = self.server.post("/profile", {"username": "private_user"})
        self.assertEqual(status, 403)
        self.assertEqual(payload["code"], "instagram_profile_private")

    def test_malformed_json_and_invalid_username_return_400(self):
        status, payload = self.server.post("/profile", raw=b"{bad json")
        self.assertEqual(status, 400)
        self.assertEqual(payload["code"], "invalid_json")
        status, payload = self.server.post("/profile", {"username": "../etc/passwd"})
        self.assertEqual(status, 400)
        self.assertEqual(payload["code"], "invalid_request")

    def test_error_response_redacts_cookie_values(self):
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=very-secret-cookie; csrftoken=csrf-secret"}, clear=False):
            error = ProviderError("instagram_provider_failed", "provider failed with sessionid=very-secret-cookie", 502)
            with patch("app.extract_with_fallback", side_effect=error):
                status, payload = self.server.post("/profile", {"username": "nasa"})
        self.assertEqual(status, 502)
        self.assertNotIn("very-secret-cookie", payload["error"])


if __name__ == "__main__":
    unittest.main()


class GalleryDlRsProviderTests(unittest.TestCase):
    def test_rust_extractor_is_anonymous_by_default_and_parses_profile_media(self):
        payload = json.dumps([
            [3, "https://scontent.cdninstagram.com/photo.jpg", {
                "post_shortcode": "RUST123",
                "post_id": "123",
                "post_url": "https://www.instagram.com/p/RUST123/",
                "display_url": "https://scontent.cdninstagram.com/photo.jpg",
                "extension": "jpg",
            }]
        ])
        completed = subprocess.CompletedProcess(
            args=["gallery-dl-rs"], returncode=0, stdout=payload, stderr="")
        with patch.dict(os.environ, {}, clear=True), patch.object(
            app.subprocess, "run", return_value=completed
        ) as run:
            rows = app.gallery_dl_rs_records("public_creator", 25)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["post_shortcode"], "RUST123")
        command = run.call_args.args[0]
        self.assertEqual(command[0], "gallery-dl-rs")
        self.assertIn("--extractor", command)
        self.assertIn("native", command)
        self.assertIn("https://www.instagram.com/public_creator/posts/", command)
        self.assertNotIn("--cookies", command)

    def test_rate_limit_stops_provider_fallback(self):
        with patch.object(app, "gallery_dl_rs_records", side_effect=ProviderError(
            "instagram_rate_limited", "Instagram rate limit reached.", 429
        )), patch.object(app, "gallery_dl_records") as legacy, patch.object(
            app, "instaloader_records"
        ) as instaloader:
            app._INSTAGRAM_RATE_LIMIT_COOLDOWNS.clear()
            with self.assertRaises(ProviderError) as raised:
                app.extract_with_fallback("rate_limited_profile", 10)
        self.assertEqual(raised.exception.code, "instagram_rate_limited")
        legacy.assert_not_called()
        instaloader.assert_not_called()
