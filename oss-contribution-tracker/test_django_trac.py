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


class TestDjangoTrac(unittest.TestCase):
    def setUp(self):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        self.django = next(repo for repo in snapshot["repos"] if repo["key"] == "django")
        self.ticket = self.django["trac_issues"][0]

    def test_reported_ticket_is_converted_and_rendered(self):
        row = self.ticket
        csv = f'\ufeffid,Summary,Status\r\n{row["n"]},{row["title"]},new\r\n'
        with mock.patch.object(refresh, "run", return_value=csv):
            issues, stale = refresh.django_trac_issues()
        self.assertEqual(issues, [row])
        self.assertFalse(stale)
        self.django["issues"] = issues
        html = refresh.account_block(self.django, self.django["target"])
        self.assertIn(row["url"], html)
        self.assertIn(row["title"], html)

    def test_failure_uses_saved_trac_tickets_and_marks_them(self):
        for result in (subprocess.CalledProcessError(22, "curl"), "unexpected response"):
            with self.subTest(result=result):
                with mock.patch.object(refresh, "run", side_effect=result if isinstance(result, Exception) else None,
                                       return_value=result if isinstance(result, str) else None):
                    with contextlib.redirect_stderr(io.StringIO()):
                        issues, stale = refresh.django_trac_issues()
                self.assertEqual(issues, self.django["trac_issues"])
                self.assertTrue(stale)
        self.django["trac_stale"] = True
        self.assertIn("Django Trac unavailable; showing saved tickets.",
                      refresh.account_block(self.django, self.django["target"]))


if __name__ == "__main__":
    unittest.main()
