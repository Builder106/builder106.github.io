import importlib.util
import json
import pathlib
import re
import unittest


ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("tracker_refresh", ROOT / "refresh.py")
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class TestGroups(unittest.TestCase):
    def test_every_repo_is_in_exactly_one_group(self):
        grouped = [key for _anchor, _name, _logos, keys in refresh.GROUPS for key in keys]
        self.assertEqual(sorted(grouped), sorted(repo[0] for repo in refresh.REPOS))

    def test_page_shows_each_repo_once_under_its_group(self):
        html = refresh.build_html(json.loads((ROOT / "data.json").read_text(encoding="utf-8")))
        ids = re.findall(r'<section class="projects?" id="([^"]+)"', html)
        expected = [i for anchor, _name, _logos, keys in refresh.GROUPS for i in (anchor, *keys)]
        self.assertEqual(ids, expected)
        self.assertEqual(html.count('scope="rowgroup"'), len(refresh.GROUPS))

    def test_every_group_title_has_its_logos(self):
        for anchor, name, logos, _keys in refresh.GROUPS:
            with self.subTest(group=anchor):
                self.assertTrue(logos)
                self.assertEqual(refresh.project_group(anchor, name, logos, []).count("<svg"), len(logos))


if __name__ == "__main__":
    unittest.main()
