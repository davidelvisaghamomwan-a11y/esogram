import unittest
from unittest.mock import patch

from app import normalize_records, extract_with_fallback, parse_gallery_dl_output, cookie_values, gallery_dl_records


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

if __name__ == "__main__":
    unittest.main()
