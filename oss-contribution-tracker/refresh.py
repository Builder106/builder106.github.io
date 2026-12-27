#!/usr/bin/env python3
"""Regenerate index.html from live contribution data.

Pulls authored issues/PRs from GitHub (via `gh`), GitLab, KDE Invent and Bugzilla, and
Blender's Gitea instance (via the public REST API), counts non-PR triage/review touches that
GitHub can surface, tallies the manual rows in CONTRIBUTIONS_LOG.md, and writes
a static, self-contained index.html.

Run locally (needs an authenticated `gh` and `curl`), or let the GitHub Action
run it on a schedule.
"""

from __future__ import annotations

import csv
import datetime as _dt
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.parse

AUTHOR = "Builder106"
# Bugzilla names accounts by email address; match on the public account id instead.
KDE_BUGZILLA_ID = 286500
ROOT = pathlib.Path(__file__).resolve().parent
LOG = ROOT / "CONTRIBUTIONS_LOG.md"
LOGOS = ROOT / "assets" / "logos"
# Served page lives under the portfolio's Vite public/ dir, so `vite build`
# copies it straight through to dist/oss-contribution-tracker/ -- keeps the
# live path (yinkavaughan.me/oss-contribution-tracker/) unchanged post-merge.
OUT_DIR = ROOT.parent / "public" / "oss-contribution-tracker"

# key, display name, host, verified brand colour, where the data lives, and
# a vendored logo file (or None). Colors verified 2026-07-13 against primary
# sources: glTF's own spec-repo logo + Simple Icons (#87C540/#86C540 -- both
# cited); Blender's brand guidelines page via two independent citers +
# Simple Icons (#E87D0D); Python's official python.org SVG (two-tone
# #306998/#FFD43B) cross-checked against the widely-used single-accent
# #3776AB; Neovim's own neovim.io logo pack, extracted directly from the
# SVG (#57A143).
REPOS = [
    ("gltf", "glTF-Blender-IO", "github", "KhronosGroup/glTF-Blender-IO", "#87C540", "gltf-blender-io.svg", 3),
    ("blender", "blender/blender", "gitea", "blender/blender", "#E87D0D", "blender.svg", 3),
    ("cpython", "python/cpython", "github", "python/cpython", "#3776AB", "cpython.svg", 3),
    ("django", "django/django", "github", "django/django", "#092E20", "django.svg", 1),
    ("neovim", "neovim/neovim", "github", "neovim/neovim", "#57A143", "neovim.svg", 3),
    ("flutter", "flutter/flutter", "github", "flutter/flutter", "#02569B", "flutter.svg", 1),
    ("zstd", "meta/zstd", "github", "meta/zstd", "#00E5E6", "zstd.svg", 1),
    ("aws-sdk-go", "aws/aws-sdk-go-v2", "github", "aws/aws-sdk-go-v2", "#232F3E", "aws.svg", 1),
    ("otel-go", "OpenTelemetry Go Compile Instrumentation", "github",
     "open-telemetry/opentelemetry-go-compile-instrumentation", "#425CC7", "opentelemetry.svg", 1),
    ("opencost", "opencost/opencost", "github", "opencost/opencost", "#63E892", "opencost.svg", 1),
    ("kubescape", "kubescape/regolibrary", "github", "kubescape/regolibrary", "#2916FC", "kubescape.svg", 1),
    ("glaxnimate", "KDE Glaxnimate", "invent", "graphics/glaxnimate", "#3250B0", "glaxnimate.svg", 1),
    ("gitlab-cli", "gitlab-org/cli", "gitlab", "gitlab-org/cli", "#FC6D26", "gitlab.svg", 1),
    ("gitlab", "gitlab-org/gitlab", "gitlab", "gitlab-org/gitlab", "#FC6D26", "gitlab.svg", 1),
    ("gitlab-runner", "gitlab-org/gitlab-runner", "gitlab", "gitlab-org/gitlab-runner", "#FC6D26", "gitlab.svg", 1),
]

# Page sections, in display order: anchor, heading, logo files, and the REPOS
# keys in each. FAANG shows only the companies whose projects are listed.
GROUPS = [
    ("gsoc", "Google Summer of Code", ["gsoc.svg"],
     ["gltf", "blender", "cpython", "django", "neovim", "glaxnimate"]),
    ("faang", "FAANG", ["google.svg", "meta.svg", "amazon.svg"],
     ["flutter", "zstd", "aws-sdk-go"]),
    ("lfx", "LFX Mentorship", ["lfx.svg"],
     ["otel-go", "opencost", "kubescape"]),
    ("gitlab-projects", "GitLab", ["gitlab.svg"],
     ["gitlab-cli", "gitlab", "gitlab-runner"]),
]

# Pull request targets that differ from the issue target. GitHub refused a
# second open Neovim pull request.
PR_TARGETS = {"neovim": 1}

# non-PR activity buckets. `query` rows are counted from GitHub; `manual` rows
# are tallied from CONTRIBUTIONS_LOG.md by matching (project, tag). The repo
# key ties each bucket back to REPOS so it can reuse that repo's real logo
# mark and color instead of duplicating them here.
MANUAL = [
    ("Blender", "blender", [
        ("Bug triage: repro, mark confirmed", "target 1 / wk", "manual", "triage"),
        ("Patch review on others' PRs", "target 1 / wk", "manual", "review"),
        ("Module meeting attendance", "pipeline-IO / glTF · weekly", "manual", "meeting"),
    ]),
    ("Neovim", "neovim", [
        ("Issue triage: label, repro, dedup", "target 1 / wk", "query", "neovim:comments"),
        ("Answer GitHub Discussions", "target 1 / wk", "query", "neovim:discussions"),
        ("Patch review on others' PRs", "target 1 / wk", "query", "neovim:reviews"),
        ("Discourse / Matrix answers", ":h-documented behavior", "manual", "answer"),
    ]),
    ("cpython", "cpython", [
        ("Discourse: Core Dev / PEPs / Ideas", "discuss.python.org · site-wide", "query", "cpython:discourse"),
        ("Patch review on others' PRs", "target 1 / wk", "query", "cpython:reviews"),
    ]),
    ("glTF-Blender-IO", "gltf", [
        ("Community forum / working group", "khronos.org · gltf", "manual", "community"),
        ("Patch review on others' PRs", "target 1 / wk", "query", "gltf:reviews"),
    ]),
]

_LOGO_CACHE: dict[str, tuple[str, str, str]] = {}


def logo_svg(filename: str | None) -> tuple[str, str, str]:
    """Inline an svg's inner body (no outer <svg> wrapper, no XML prolog),
    its OWN viewBox, and any fill set on the outer <svg> tag itself.

    Source files vary in both respects: Simple Icons files (glTF, Blender,
    Python) set fill="#hex" on the outer <svg>, relying on inheritance down
    to <path> -- stripping that outer tag to build our own wrapper silently
    drops the color and every path renders default black. The official
    Neovim mark instead sets fill per-<path> and has no outer fill, so this
    returns "" for it and the wrapper simply omits the attribute. Also keep
    each file's native viewBox (24x24 Simple Icons vs. 601x736 Neovim) --
    forcing a shared box would badly mis-scale the non-square one."""
    if not filename:
        return "", "0 0 24 24", ""
    if filename not in _LOGO_CACHE:
        raw = (LOGOS / filename).read_text(encoding="utf-8")
        open_tag = re.search(r"<svg[^>]*>", raw)
        tag_str = open_tag.group(0) if open_tag else ""
        vb_match = re.search(r'viewBox="([^"]+)"', tag_str)
        vb = vb_match.group(1) if vb_match else "0 0 24 24"
        fill_match = re.search(r'(?<!-)\bfill="([^"]+)"', tag_str)
        fill = fill_match.group(1) if fill_match else ""
        body = re.search(r"<svg[^>]*>(.*)</svg>", raw, re.S)
        _LOGO_CACHE[filename] = (body.group(1).strip() if body else "", vb, fill)
    return _LOGO_CACHE[filename]


def run(cmd: list[str]) -> str:
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout


def curl_kde(url: str) -> str:
    # --retry covers timeouts, 408, 429, and 5xx responses.
    return run(["curl", "-fsS", "--max-time", "20", "--retry", "2", url])


def failure_reason(error: Exception) -> str:
    detail = (getattr(error, "stderr", None) or "").strip()
    return " ".join((detail or f"{type(error).__name__}: {error}").split())


def gh_search(kind: str, extra: list[str]) -> list[dict]:
    fields = "repository,title,state,url,number,closedAt"
    out = run(["gh", "search", kind, "--author", AUTHOR, "--json", fields,
               "--limit", "100", *extra])
    return json.loads(out or "[]")


def gh_supp(kind: str, flag: str) -> dict[str, list[dict]]:
    """Items where AUTHOR is commenter / reviewer, per repo."""
    items: dict[str, list[dict]] = {}
    for _key, _name, host, slug, _col, _logo, _target in REPOS:
        if host != "github":
            continue
        out = run(["gh", "search", kind, flag, AUTHOR, "--repo", slug,
                   "--json", "url,title,updatedAt", "--limit", "100", "--", f"-author:{AUTHOR}"])
        parsed = json.loads(out or "[]")
        formatted = []
        for p in parsed:
            formatted.append({
                "url": p["url"],
                "title": p["title"],
                "date": p["updatedAt"][:10]
            })
        items[slug] = formatted
    return items


DISCUSSION_SEARCH = (
    'query($search:String!){ search(query:$search, type: DISCUSSION, first: 50) '
    '{ nodes { ... on Discussion { title url updatedAt } } } }'
)


def gh_discussion_supp(field: str) -> dict[str, list[dict]]:
    """GitHub Discussions where AUTHOR is commenter/author, per repo."""
    items: dict[str, list[dict]] = {}
    for _key, _name, host, slug, _col, _logo, _target in REPOS:
        if host != "github":
            continue
        out = run(["gh", "api", "graphql", "-f", f"query={DISCUSSION_SEARCH}",
                   "-f", f"search=repo:{slug} {field}:{AUTHOR} -author:{AUTHOR}"])
        nodes = json.loads(out)["data"]["search"]["nodes"]
        formatted = []
        for n in nodes:
            formatted.append({
                "url": n["url"],
                "title": n["title"],
                "date": n["updatedAt"][:10]
            })
        items[slug] = formatted
    return items


def discourse_post_count(base_url: str, username: str) -> int | None:
    """Public post_count for a Discourse-forum user, or None if the API is
    unreachable or the profile is private -- e.g. discuss.python.org returns
    404 for /summary.json on a hidden profile even though the account is
    real. None means "fall back to the manual log", not "count is zero"."""
    try:
        out = subprocess.run(
            ["curl", "-s", "-w", "\n%{http_code}",
             f"{base_url}/u/{username}/summary.json"],
            capture_output=True, text=True, timeout=15).stdout
    except (subprocess.TimeoutExpired, OSError):
        return None
    body, _, status = out.rpartition("\n")
    if status.strip() != "200":
        return None
    try:
        return json.loads(body)["user_summary"]["post_count"]
    except (KeyError, json.JSONDecodeError, TypeError):
        return None


def gitea_items(slug: str, kind: str, state: str = "open") -> list[dict]:
    url = (f"https://projects.blender.org/api/v1/repos/{slug}/issues"
           f"?type={kind}&state={state}&created_by={AUTHOR}&limit=100")
    out = run(["curl", "-fsS", "--max-time", "20", url])
    items = json.loads(out or "[]")
    if not isinstance(items, list):
        raise ValueError("Gitea returned an invalid item list")
    items = [i for i in items if i.get("user", {}).get("login") == AUTHOR]
    if kind == "issues":
        return [{"n": i["number"],
                 "url": f"https://projects.blender.org/{slug}/issues/{i['number']}",
                 "state": i["state"], "title": i["title"]}
                for i in items]
    result = []
    for i in items:
        state = "merged" if i.get("pull_request", {}).get("merged") else i["state"]
        item = {"n": i["number"],
                "url": f"https://projects.blender.org/{slug}/pulls/{i['number']}",
                "state": state, "title": i["title"]}
        if state == "merged":
            item["date"] = i.get("merged_at") or ""
        result.append(item)
    return result


def gitea_data(slug: str) -> tuple[list[dict], list[dict], list[dict], bool]:
    try:
        merged = [i for i in gitea_items(slug, "pulls", "closed") if i["state"] == "merged"]
        return gitea_items(slug, "issues"), gitea_items(slug, "pulls"), merged, False
    except (OSError, subprocess.CalledProcessError, json.JSONDecodeError, ValueError, KeyError):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        cached = next((repo for repo in snapshot["repos"] if repo["key"] == "blender"), None)
        if cached is None:
            raise RuntimeError("Gitea is unavailable and no saved Blender data exists")
        print("Gitea is unavailable; using saved Blender data", file=sys.stderr)
        return ([i for i in cached["issues"] if i["state"] == "open"],
                [i for i in cached["prs"] if i["state"] == "open"],
                cached.get("merged_prs", []), True)


def gitlab_items(slug: str, kind: str, state: str = "opened") -> list[dict]:
    encoded_slug = urllib.parse.quote(slug, safe='')
    url = f"https://gitlab.com/api/v4/projects/{encoded_slug}/{kind}?author_username={AUTHOR}&state={state}&per_page=100"
    cmd = ["curl", "-s"]
    if "GITLAB_TOKEN" in os.environ:
        cmd += ["-H", f"PRIVATE-TOKEN: {os.environ['GITLAB_TOKEN']}"]
    cmd.append(url)
    out = run(cmd)
    try:
        return json.loads(out or "[]")
    except json.JSONDecodeError:
        return []


def invent_items(slug: str, kind: str, state: str = "opened") -> list[dict]:
    encoded_slug = urllib.parse.quote(slug, safe="")
    url = (f"https://invent.kde.org/api/v4/projects/{encoded_slug}/{kind}"
           f"?author_username=buildercontrib&state={state}&per_page=100")
    items = json.loads(curl_kde(url))
    if not isinstance(items, list):
        raise ValueError("KDE Invent returned an invalid item list")
    result = []
    for i in items:
        if i["state"] not in {"opened", "merged"}:
            continue
        state = "merged" if i["state"] == "merged" else "open"
        item = {"n": i["iid"], "url": i["web_url"], "state": state,
                "title": i["title"]}
        if state == "merged":
            item["date"] = i.get("merged_at") or ""
        result.append(item)
    return result


def invent_data() -> dict:
    """Saved by sync_invent.py, because KDE Invent answers GitHub's runners with 403."""
    return json.loads((ROOT / "invent.json").read_text(encoding="utf-8"))


def kde_bugzilla_issues() -> tuple[list[dict], bool]:
    """Open Glaxnimate reports; KDE takes bug reports on Bugzilla, not Invent."""
    params = urllib.parse.urlencode({
        "product": "glaxnimate", "resolution": "---", "limit": "0",
        "include_fields": "id,summary,creator,creator_detail",
    })
    url = f"https://bugs.kde.org/rest/bug?{params}"
    try:
        bugs = json.loads(curl_kde(url))["bugs"]
        issues = [{"n": b["id"],
                   "url": f"https://bugs.kde.org/show_bug.cgi?id={b['id']}",
                   "state": "open", "title": b["summary"]}
                  for b in bugs if b["creator_detail"]["id"] == KDE_BUGZILLA_ID]
        return sorted(issues, key=lambda item: item["n"], reverse=True), False
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as error:
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        cached = next((repo for repo in snapshot["repos"] if repo["key"] == "glaxnimate"), None)
        if cached is None or "bugzilla_issues" not in cached:
            raise RuntimeError("KDE Bugzilla is unavailable and no saved bug data exists")
        print(f"KDE Bugzilla is unavailable; using saved bug data ({failure_reason(error)})", file=sys.stderr)
        return cached["bugzilla_issues"], True


def django_trac_issues() -> tuple[list[dict], bool]:
    params = urllib.parse.urlencode([
        ("reporter", AUTHOR), ("status", "!closed"), ("format", "csv"),
        ("col", "id"), ("col", "summary"), ("col", "status"), ("max", "0"),
    ])
    url = f"https://code.djangoproject.com/query?{params}"
    try:
        response = run(["curl", "-fsS", "--max-time", "20", "-A", "Mozilla/5.0", url])
        reader = csv.DictReader(io.StringIO(response.lstrip("\ufeff")))
        if reader.fieldnames != ["id", "Summary", "Status"]:
            raise ValueError("Django Trac returned an invalid ticket list")
        issues = []
        for row in reader:
            number = int(row["id"])
            if not row["Summary"] or row["Status"] in ("", "closed"):
                raise ValueError("Django Trac returned an invalid ticket")
            issues.append({
                "n": number,
                "url": f"https://code.djangoproject.com/ticket/{number}",
                "state": "open",
                "title": row["Summary"],
            })
        return sorted(issues, key=lambda item: item["n"], reverse=True), False
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, csv.Error):
        snapshot = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        cached = next((repo for repo in snapshot["repos"] if repo["key"] == "django"), None)
        if cached is None or "trac_issues" not in cached:
            raise RuntimeError("Django Trac is unavailable and no saved ticket data exists")
        print("Django Trac is unavailable; using saved ticket data", file=sys.stderr)
        return cached["trac_issues"], True


def collect() -> dict:
    """Build the data structure that drives the page."""
    # gh search wants alternating "--repo <slug>" flags; build that flat list.
    repo_flags: list[str] = []
    for _k, _n, host, slug, _c, _l, _t in REPOS:
        if host == "github":
            repo_flags += ["--repo", slug]
    gh_issues = gh_search("issues", ["--state", "open", *repo_flags])
    gh_prs = gh_search("prs", ["--state", "open", *repo_flags])
    gh_merged_prs = gh_search("prs", ["--state", "closed", "--merged", *repo_flags])

    def gh_items(rows: list[dict], slug: str) -> list[dict]:
        name = slug.split("/")[-1]
        items = []
        for r in rows:
            if r["repository"]["name"] == name:
                item = {"n": r["number"], "url": r["url"],
                        "state": r["state"], "title": r["title"]}
                if item["state"] == "merged":
                    item["date"] = r.get("closedAt") or ""
                items.append(item)
        return sorted(items, key=lambda x: (x.get("date", ""), x["n"]), reverse=True)

    repos = []
    for key, name, host, slug, col, logo, target in REPOS:
        stale = False
        if host == "github":
            issues = gh_items(gh_issues, slug)
            prs = gh_items(gh_prs, slug)
            merged_prs = gh_items(gh_merged_prs, slug)
        elif host == "gitea":
            issues, prs, merged_prs, stale = gitea_data(slug)
        elif host == "gitlab":
            issues = [{"n": i["iid"],
                       "url": i["web_url"],
                       "state": "open" if i["state"] == "opened" else i["state"],
                       "title": i["title"]}
                      for i in gitlab_items(slug, "issues") if i["state"] == "opened"]
            prs = [{"n": i["iid"],
                    "url": i["web_url"],
                    "state": "open" if i["state"] == "opened" else i["state"],
                    "title": i["title"]}
                   for i in gitlab_items(slug, "merge_requests") if i["state"] == "opened"]
            merged_prs = [{"n": i["iid"], "url": i["web_url"], "state": "merged",
                           "title": i["title"], "date": i.get("merged_at") or ""}
                          for i in gitlab_items(slug, "merge_requests", "merged")
                          if i["state"] == "merged"]
        elif host == "invent":
            invent = invent_data()
            issues, prs, merged_prs = invent["issues"], invent["prs"], invent["merged_prs"]
        repo = {"key": key, "name": name, "host": host, "color": col,
                "logo": logo, "target": target, "issues": issues, "prs": prs,
                "merged_prs": merged_prs}
        if key in PR_TARGETS:
            repo["pr_target"] = PR_TARGETS[key]
        if key == "django":
            trac_issues, trac_stale = django_trac_issues()
            repo["trac_issues"] = trac_issues
            repo["issues"] = trac_issues + issues
            if trac_stale:
                repo["trac_stale"] = True
        if key == "glaxnimate":
            bugs, bugzilla_stale = kde_bugzilla_issues()
            repo["bugzilla_issues"] = bugs
            repo["invent_updated"] = invent["updated"]
            repo["issues"] = bugs + issues
            if bugzilla_stale:
                repo["bugzilla_stale"] = True
        if stale:
            repo["stale"] = True
        repos.append(repo)

    comments = gh_supp("issues", "--commenter")
    reviews = gh_supp("prs", "--reviewed-by")
    discussions = gh_discussion_supp("commenter")
    tallies = log_items()
    misc = other_contributions()
    discourse = {"cpython": discourse_post_count("https://discuss.python.org", AUTHOR)}
    
    today = _dt.date.today()
    week_start = (today - _dt.timedelta(days=today.weekday())).isoformat()

    return {
        "as_of": today.isoformat(),
        "week_start": week_start,
        "author": AUTHOR,
        "repos": repos,
        "gh_comments": comments,
        "gh_reviews": reviews,
        "gh_discussions": discussions,
        "discourse": discourse,
        "log": tallies,
        "misc": misc,
    }


MISC_LIMIT = 10  # most recent one-offs to show; the rest live on the GitHub link


def other_contributions() -> list[dict]:
    """PRs authored outside the GSoC target repos and outside my own repos --
    the rest of the portfolio, with no 3/3 cadence to track against."""
    out = run(["gh", "search", "prs", "--author", AUTHOR, "--json",
               "repository,title,state,url,number,createdAt", "--limit", "100"])
    rows = json.loads(out or "[]")
    target_slugs = {slug.lower() for _k, _n, host, slug, _c, _l, _t in REPOS if host == "github"}
    items = []
    for r in rows:
        owner_repo = r["repository"]["nameWithOwner"]
        if owner_repo.lower().startswith(f"{AUTHOR.lower()}/") or owner_repo.lower() in target_slugs:
            continue
        if r["state"].lower() == "closed":
            continue
        items.append({"repo": owner_repo, "n": r["number"], "url": r["url"],
                      "state": r["state"].lower(), "title": r["title"], "date": r["createdAt"][:10]})
    items.sort(key=lambda x: x["date"], reverse=True)
    return items[:MISC_LIMIT]


def log_items() -> dict[str, list[dict]]:
    """Get manual rows by 'Project | ... | tag' pattern in the log."""
    if not LOG.exists():
        return {}
    text = LOG.read_text(encoding="utf-8")
    items: dict[str, list[dict]] = {}
    for line in text.splitlines():
        if not line.startswith("|") or "date" in line.lower() or "---" in line:
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) < 5:
            continue
        date = cells[0]
        proj, kind = cells[1].lower(), cells[2].lower()
        link = cells[3]
        note = cells[4]
        
        key = f"{proj}:{kind}"
        if key not in items:
            items[key] = []
        items[key].append({
            "url": link,
            "title": note,
            "date": date
        })
    return items


# ---------------------------------------------------------------------------
# rendering
# ---------------------------------------------------------------------------

def active_count(items: list[dict]) -> int:
    return sum(1 for i in items if i["state"] == "open")


def item_row(item: dict) -> str:
    state = item["state"]
    return (f'<li class="item item--{state}">'
            f'<a href="{item["url"]}" target="_blank" rel="noopener noreferrer">'
            f'<span class="item__n">#{item["n"]}</span>'
            f'<span class="item__title">{esc(item["title"])}</span></a>'
            + (f'<span class="item__state">{state}</span>' if state != "open" else "")
            + '</li>')


def count_label(active: int, target: int) -> str:
    cls = "count" if active >= target else "count count--short"
    return f'<span class="{cls}">{active} of {target}</span>'


def pr_target(repo: dict) -> int:
    return repo.get("pr_target", repo["target"])


def esc(s: str) -> str:
    return (s.replace("&", "&amp;").replace("<", "&lt;")
             .replace(">", "&gt;").replace('"', "&quot;"))


def account_column(items: list[dict], target: int, label: str) -> str:
    active = [i for i in items if i["state"] == "open"]
    if active:
        entries = '<ul class="items">' + "".join(item_row(i) for i in active) + "</ul>"
    else:
        entries = '<p class="none">Nothing open.</p>'
    return (f'<div class="col">'
            f'<h4 class="col__head">{label} {count_label(len(active), target)}</h4>'
            f'{entries}</div>')


def merged_section(items: list[dict]) -> str:
    if not items:
        return ""
    entries = "".join(item_row(i) for i in items)
    label = "pull request" if len(items) == 1 else "pull requests"
    return (f'<details class="done"><summary>{len(items)} merged {label}</summary>'
            f'<ul class="items">{entries}</ul></details>')


def logo_mark(filename: str | None, cls: str) -> str:
    """The vendored logo with its own fills, or nothing without a logo file."""
    body, view_box, fill = logo_svg(filename)
    if not body:
        return ""
    fill_attr = f' fill="{fill}"' if fill else ""
    return (f'<span class="{cls}" aria-hidden="true">'
            f'<svg viewBox="{view_box}"{fill_attr} xmlns="http://www.w3.org/2000/svg">{body}</svg></span>')


def account_mark(repo: dict, cls: str) -> str:
    mark = logo_mark(repo["logo"], cls)
    if not mark:
        return ""
    if repo["key"] == "django":
        return f'<a class="django-logo" href="https://www.djangoproject.com/" aria-label="Django website">{mark}</a>'
    return mark


HOSTS = {"github": "GitHub", "gitea": "projects.blender.org", "gitlab": "GitLab", "invent": "KDE Invent and Bugzilla"}


def account_block(repo: dict, target: int) -> str:
    pause_notice = ""
    host_label = "Trac and GitHub" if repo["key"] == "django" else HOSTS.get(repo["host"], repo["host"])
    stale_notice = f'<p class="pause">{host_label} unavailable; showing last saved results.</p>' if repo.get("stale") else ""
    if "invent_updated" in repo:
        updated = _dt.date.fromisoformat(repo["invent_updated"])
        stale_notice += f'<p class="pause">KDE Invent data last updated on {updated.strftime("%B %-d, %Y")}.</p>'
    if repo.get("trac_stale"):
        stale_notice += '<p class="pause">Django Trac unavailable; showing saved tickets.</p>'
    if repo.get("bugzilla_stale"):
        stale_notice += '<p class="pause">KDE Bugzilla unavailable; showing saved bugs.</p>'
    if "paused_until" in repo:
        from datetime import datetime
        pause_date = datetime.strptime(repo["paused_until"], "%Y-%m-%d")
        pause_notice = f'<p class="pause">Paused until {pause_date.strftime("%B %-d")}.</p>'

    return (f'''
      <section class="project" id="{repo['key']}">
        <h3 class="project__name">{account_mark(repo, "logo")}{repo['name']}
          <span class="project__host">on {host_label}</span></h3>
        {pause_notice}{stale_notice}
        <div class="project__cols">
          {account_column(repo['issues'], target, 'Issues')}
          {account_column(repo['prs'], pr_target(repo), 'Pull requests')}
        </div>
        {merged_section(repo.get('merged_prs', []))}
      </section>''')


def summary_row(repo: dict, target: int) -> str:
    ai, ap = active_count(repo["issues"]), active_count(repo["prs"])
    stale = " (saved results)" if repo.get("stale") else ""
    mark = account_mark(repo, "logo")
    if repo["key"] == "django":
        label = f'{mark}<a href="#django">{repo["name"]}{stale}</a>'
    else:
        label = f'<a href="#{repo["key"]}">{mark}{repo["name"]}{stale}</a>'
    return (f'<tr><th scope="row">{label}</th>'
            f'<td>{count_label(ai, target)}</td><td>{count_label(ap, pr_target(repo))}</td>'
            f'<td>{len(repo.get("merged_prs", []))}</td></tr>')


def summary_group(anchor: str, name: str, logos: list[str], repos: list[dict]) -> str:
    marks = "".join(logo_mark(f, "logo") for f in logos)
    rows = "".join(summary_row(r, r["target"]) for r in repos)
    return (f'<tbody><tr class="summary__group"><th scope="rowgroup" colspan="4">'
            f'<a href="#{anchor}">{marks}{name}</a></th></tr>{rows}</tbody>')


def project_group(anchor: str, name: str, logos: list[str], repos: list[dict]) -> str:
    marks = "".join(logo_mark(f, "logo") for f in logos)
    blocks = "".join(account_block(r, r["target"]) for r in repos)
    return (f'<section class="projects" id="{anchor}" aria-labelledby="{anchor}-head">'
            f'<h2 id="{anchor}-head">{marks}{name}</h2>{blocks}</section>')


def build_html(data: dict) -> str:
    repos = data["repos"]
    by_key = {r["key"]: r for r in repos}
    groups = [(anchor, name, logos, [by_key[k] for k in keys]) for anchor, name, logos, keys in GROUPS]

    active_issues = sum(active_count(r["issues"]) for r in repos)
    active_prs = sum(active_count(r["prs"]) for r in repos)
    merged_prs = sum(len(r.get("merged_prs", [])) for r in repos)
    cap = sum(r["target"] for r in repos)
    pr_cap = sum(pr_target(r) for r in repos)

    trial_rows = "".join(summary_group(*g) for g in groups)
    accounts = "".join(project_group(*g) for g in groups)

    posted = active_issues + active_prs
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    tmpl = (ROOT / "template.html").read_text(encoding="utf-8")
    return (tmpl
            .replace("/*STYLE*/", css)
            .replace("<!--ASOF-->", data["as_of"])
            .replace("<!--AUTHOR-->", data["author"])
            .replace("<!--TB_POSTED-->", str(posted))
            .replace("<!--TB_CAP-->", str(cap + pr_cap))
            .replace("<!--TB_TOFILL-->", str(max(0, cap + pr_cap - posted)))
            .replace("<!--TB_ISSUES-->", str(active_issues))
            .replace("<!--TB_PRS-->", str(active_prs))
            .replace("<!--TB_CAPHALF-->", str(cap))
            .replace("<!--TB_MERGED-->", str(merged_prs))
            .replace("<!--TRIAL_ROWS-->", trial_rows)
            .replace("<!--ACCOUNTS-->", accounts))


def main() -> int:
    data = collect()

    # Preserve paused_until fields from previous data
    try:
        old_data = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        old_by_key = {r["key"]: r for r in old_data.get("repos", [])}
        for repo in data["repos"]:
            if repo["key"] in old_by_key and "paused_until" in old_by_key[repo["key"]]:
                repo["paused_until"] = old_by_key[repo["key"]]["paused_until"]
    except (FileNotFoundError, json.JSONDecodeError):
        pass

    (ROOT / "data.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    import shutil
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "index.html").write_text(build_html(data), encoding="utf-8")
    for f in ["favicon.svg", "apple-touch-icon.png", "favicon.ico", "dependency.jpg", "portrait.jpg"]:
        if (ROOT / f).exists():
            shutil.copy(ROOT / f, OUT_DIR / f)
    ai = sum(active_count(r["issues"]) for r in data["repos"])
    ap = sum(active_count(r["prs"]) for r in data["repos"])
    total_cap = sum(r["target"] for r in data["repos"])
    total_pr_cap = sum(pr_target(r) for r in data["repos"])
    print(f"refreshed {data['as_of']}: active issues {ai}/{total_cap}, active PRs {ap}/{total_pr_cap}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
