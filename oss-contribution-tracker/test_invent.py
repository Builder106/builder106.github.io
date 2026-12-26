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


class TestInventData(unittest.TestCase):
    def setUp(self):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        self.repos = {repo["key"]: repo for repo in snapshot["repos"]}

    def test_page_shows_when_invent_data_was_last_updated(self):
        repo = {**self.repos["glaxnimate"], "invent_updated": refresh.invent_data()["updated"]}
        html = refresh.account_block(repo, repo["target"])
        self.assertRegex(html, r"KDE Invent data last updated on [A-Z][a-z]+ \d+, \d{4}\.")
        self.assertNotIn("unavailable", html)

    def test_stale_notice_names_the_host_that_failed(self):
        repo = {**self.repos["blender"], "stale": True}
        html = refresh.account_block(repo, repo["target"])
        self.assertIn("projects.blender.org unavailable; showing last saved results.", html)

    def test_neovim_has_a_separate_pull_request_target(self):
        self.assertEqual(refresh.PR_TARGETS["neovim"], 1)
        repo = {**self.repos["neovim"], "target": 3, "pr_target": 1}
        for html in (refresh.account_block(repo, 3), refresh.summary_row(repo, 3)):
            self.assertRegex(html, r"(?s)\d of 3</span>.*\d of 1</span>")


class TestFailureReason(unittest.TestCase):
    def test_curl_error_reaches_the_log(self):
        error = subprocess.CalledProcessError(22, "curl", stderr="curl: (22) error: 403\n")
        log = io.StringIO()
        with mock.patch.object(refresh, "run", side_effect=error), contextlib.redirect_stderr(log):
            refresh.kde_bugzilla_issues()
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
