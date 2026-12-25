import os
import unittest
from http.cookiejar import MozillaCookieJar
from unittest.mock import patch

from app import normalize_records, extract_with_fallback, parse_gallery_dl_output, cookie_values, gallery_dl_records, write_cookie_file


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
        records, queued = parse_gallery_dl_output(output)
        self.assertFalse(queued)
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
        records, _ = parse_gallery_dl_output(output)
        posts = normalize_records(records)
        self.assertEqual(len(posts), 1)
        self.assertEqual(len(posts[0]["images"]), 2)

    def test_detects_instagram_login_wall_queue(self):
        output = '[[6, "https://www.instagram.com/nasa/posts/", {"category": "instagram", "subcategory": "user"}]]'
        records, queued = parse_gallery_dl_output(output)
        self.assertEqual(records, [])
        self.assertTrue(queued)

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
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": "sessionid=abc; csrftoken=xyz"}, clear=False):
            self.assertEqual(cookie_values(), {"sessionid": "abc", "csrftoken": "xyz"})
        with patch.dict("os.environ", {"GALLERY_DL_COOKIES": '[{"name":"sessionid","value":"abc"}]'}, clear=False):
            self.assertEqual(cookie_values(), {"sessionid": "abc"})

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
        run.return_value.stdout = '[[6, "https://www.instagram.com/nasa/posts/", {"category": "instagram"}]]'
        with self.assertRaisesRegex(RuntimeError, "login wall"):
            gallery_dl_records("nasa", 3)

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
        from app import extract_stories_with_fallback
        gallery.return_value = [{"storyId": "1", "mediaType": "IMAGE", "imageUrl": "https://cdn.example/s.jpg"}]
        items, provider = extract_stories_with_fallback("nasa", 5)
        self.assertEqual(provider, "gallery-dl")
        self.assertEqual(items[0]["storyId"], "1")

if __name__ == "__main__":
    unittest.main()
