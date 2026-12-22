import unittest

from app import normalize_records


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


if __name__ == "__main__":
    unittest.main()
