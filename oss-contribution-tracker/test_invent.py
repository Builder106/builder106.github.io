import contextlib
import importlib.util
import io
import json
import pathlib
import subprocess
import unittest
from unittest import mock


ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("tracker_refresh", ROOT / "refresh.py")
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class TestInventFallback(unittest.TestCase):
    def test_unavailable_invent_keeps_saved_results_and_marks_them(self):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        saved = next(repo for repo in snapshot["repos"] if repo["key"] == "glaxnimate")
        with mock.patch.object(refresh, "invent_items", side_effect=subprocess.CalledProcessError(22, "curl")):
            with contextlib.redirect_stderr(io.StringIO()):
                issues, prs, merged_prs, stale = refresh.invent_data("graphics/glaxnimate")
        self.assertEqual(issues, [i for i in saved["issues"] if i not in saved["bugzilla_issues"]])
        self.assertEqual(prs, saved["prs"])
        self.assertEqual(merged_prs, saved.get("merged_prs", []))
        self.assertTrue(stale)

        saved["stale"] = True
        html = refresh.build_html(snapshot)
        self.assertIn("KDE Invent unavailable; showing last saved results.", html)
        self.assertIn("KDE Glaxnimate (saved results)", html)
        self.assertIn("https://invent.kde.org/graphics/glaxnimate/-/merge_requests/118", html)


class TestFailureReason(unittest.TestCase):
    def test_curl_error_reaches_the_log(self):
        error = subprocess.CalledProcessError(22, "curl", stderr="curl: (22) error: 403\n")
        for fetch in (lambda: refresh.invent_data("graphics/glaxnimate"), refresh.kde_bugzilla_issues):
            log = io.StringIO()
            with mock.patch.object(refresh, "run", side_effect=error), contextlib.redirect_stderr(log):
                fetch()
            self.assertIn("(curl: (22) error: 403)", log.getvalue())


class TestBugzilla(unittest.TestCase):
    def setUp(self):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        self.repo = next(repo for repo in snapshot["repos"] if repo["key"] == "glaxnimate")
        self.bug = self.repo["bugzilla_issues"][0]

    def test_only_own_bugs_are_converted_and_rendered(self):
        response = json.dumps({"bugs": [
            {"id": self.bug["n"], "summary": self.bug["title"],
             "creator_detail": {"id": refresh.KDE_BUGZILLA_ID}},
            {"id": 1, "summary": "someone else's bug", "creator_detail": {"id": 1}},
        ]})
        with mock.patch.object(refresh, "run", return_value=response):
            issues, stale = refresh.kde_bugzilla_issues()
        self.assertEqual(issues, [self.bug])
        self.assertFalse(stale)
        self.assertIn(self.bug["url"], refresh.account_block(self.repo, self.repo["target"]))

    def test_failure_uses_saved_bugs_and_marks_them(self):
        for response in ("not json", '{"error": true}'):
            with self.subTest(response=response):
                with mock.patch.object(refresh, "run", return_value=response):
                    with contextlib.redirect_stderr(io.StringIO()):
                        issues, stale = refresh.kde_bugzilla_issues()
                self.assertEqual(issues, self.repo["bugzilla_issues"])
                self.assertTrue(stale)
        self.repo["bugzilla_stale"] = True
        self.assertIn("KDE Bugzilla unavailable; showing saved bugs.",
                      refresh.account_block(self.repo, self.repo["target"]))


if __name__ == "__main__":
    unittest.main()
