#!/usr/bin/env python3
"""Commit KDE Invent contributions to main as invent.json when they change.

KDE Invent answers GitHub's hosted runners with 403, so this runs on a schedule
from another machine and the deploy job reads the committed file. The commit goes
through GitHub's API, which signs it and leaves the local checkout alone.

Needs `curl` and an authenticated `gh`.
"""

from __future__ import annotations

import base64
import datetime as _dt
import json
import subprocess
import sys

import refresh

OWNER, REPO = "Builder106", "builder106.github.io"
SLUG = "graphics/glaxnimate"
PATH = "oss-contribution-tracker/invent.json"

READ = """query($owner: String!, $repo: String!, $file: String!) {
  repository(owner: $owner, name: $repo) {
    ref(qualifiedName: "refs/heads/main") { target { oid } }
    object(expression: $file) { ... on Blob { text } }
  }
}"""
COMMIT = """mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { url } }
}"""


def graphql(query: str, variables: dict) -> dict:
    result = subprocess.run(["gh", "api", "graphql", "--input", "-"],
                            input=json.dumps({"query": query, "variables": variables}),
                            capture_output=True, text=True, check=True, timeout=60)
    return json.loads(result.stdout)["data"]


def fetch() -> dict:
    return {"issues": refresh.invent_items(SLUG, "issues"),
            "prs": refresh.invent_items(SLUG, "merge_requests"),
            "merged_prs": refresh.invent_items(SLUG, "merge_requests", "merged")}


def sync() -> str:
    live = fetch()
    repo = graphql(READ, {"owner": OWNER, "repo": REPO, "file": f"main:{PATH}"})["repository"]
    saved = json.loads(repo["object"]["text"]) if repo["object"] else {}
    if all(saved.get(key) == items for key, items in live.items()):
        return "KDE Invent data is unchanged"
    # Merged requests stay merged, so a missing one means a bad response.
    lost = {i["n"] for i in saved.get("merged_prs", [])} - {i["n"] for i in live["merged_prs"]}
    if lost:
        raise ValueError(f"KDE Invent response is missing merged requests {sorted(lost)}")

    content = json.dumps({"updated": _dt.date.today().isoformat(), **live}, indent=2) + "\n"
    commit = graphql(COMMIT, {"input": {
        "branch": {"repositoryNameWithOwner": f"{OWNER}/{REPO}", "branchName": "main"},
        "expectedHeadOid": repo["ref"]["target"]["oid"],
        "message": {"headline": "chore(oss-tracker): update KDE Invent data"},
        "fileChanges": {"additions": [
            {"path": PATH, "contents": base64.b64encode(content.encode()).decode()}]},
    }})["createCommitOnBranch"]["commit"]
    return f"committed {commit['url']}"


if __name__ == "__main__":
    try:
        print(sync())
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as error:
        sys.exit(f"KDE Invent sync failed: {refresh.failure_reason(error)}")
