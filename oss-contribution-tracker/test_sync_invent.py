import base64
import json
import pathlib
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import sync_invent

MERGED = {"n": 1, "url": "u", "state": "merged", "title": "t", "date": "d"}
LIVE = {"issues": [], "prs": [], "merged_prs": [MERGED]}


class TestSyncInvent(unittest.TestCase):
    def sync(self, live, saved):
        blob = {"text": json.dumps(saved)} if saved is not None else None
        responses = [
            {"repository": {"ref": {"target": {"oid": "abc"}}, "object": blob}},
            {"createCommitOnBranch": {"commit": {"url": "commit-url"}}},
        ]
        with (mock.patch.object(sync_invent, "fetch", return_value=live),
              mock.patch.object(sync_invent, "graphql", side_effect=responses) as graphql):
            try:
                return sync_invent.sync(), graphql
            finally:
                self.calls = graphql.call_count

    def test_unchanged_data_is_not_committed(self):
        self.sync(LIVE, {"updated": "2026-01-01", **LIVE})
        self.assertEqual(self.calls, 1)

    def test_new_or_changed_data_is_committed_on_the_head_it_was_compared_with(self):
        for saved in (None, {"updated": "2026-01-01", **LIVE, "merged_prs": []}):
            with self.subTest(saved=saved):
                result, graphql = self.sync(LIVE, saved)
                self.assertEqual(result, "committed commit-url")
                sent = graphql.call_args.args[1]["input"]
                self.assertEqual(sent["expectedHeadOid"], "abc")
                addition = sent["fileChanges"]["additions"][0]
                written = json.loads(base64.b64decode(addition["contents"]))
                self.assertEqual({k: written[k] for k in LIVE}, LIVE)

    def test_response_missing_merged_requests_is_rejected(self):
        with self.assertRaises(ValueError):
            self.sync({**LIVE, "merged_prs": []}, LIVE)
        self.assertEqual(self.calls, 1)


if __name__ == "__main__":
    unittest.main()
