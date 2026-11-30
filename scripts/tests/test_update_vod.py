
import unittest

from scripts.update_vod import merge_records


class MergeRecordsTests(unittest.TestCase):
    def test_exact_duplicate_is_removed_and_custom_fields_are_preserved(self):
        original = {
            "id": 238,
            "type": "movie",
            "title": "Original",
            "playback_sources": [{"provider": "official", "url": "https://example.org"}],
        }
        existing = [dict(original), dict(original)]
        fresh = [{
            "id": 238,
            "tmdb_id": 238,
            "type": "movie",
            "title": "Updated metadata",
            "overview": "new summary",
            "release_date": "1972-03-14",
            "rating": 8.7,
            "poster": None,
            "backdrop": None,
            "watch_providers": {},
            "metadata_source": "TMDB",
        }]
        result = merge_records(existing, fresh, "movie")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["title"], "Updated metadata")
        self.assertEqual(result[0]["playback_sources"], original["playback_sources"])

    def test_conflicting_duplicate_is_not_silently_discarded(self):
        existing = [
            {"id": 100, "title": "First"},
            {"id": 100, "title": "Different metadata"},
        ]
        with self.assertRaisesRegex(ValueError, "Conflicting duplicate"):
            merge_records(existing, [], "movie")

    def test_custom_non_tmdb_entries_are_preserved_and_new_metadata_appended(self):
        custom = {"id": "local-special", "title": "Custom entry", "custom_flag": True}
        fresh = [{"id": 9001, "tmdb_id": 9001, "type": "movie", "title": "New"}]
        result = merge_records([custom], fresh, "movie")
        self.assertEqual(result[0], custom)
        self.assertEqual(result[1]["id"], 9001)


if __name__ == "__main__":
    unittest.main()
