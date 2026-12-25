#!/usr/bin/env python3
"""Move screenshots from the Immich timeline to Immich's Archive.

A screenshot is an image with "screenshot" in its filename (old Android ones) or the
marker iOS writes into the file, EXIF UserComment = "Screenshot". The marker is read from
the file because Immich stopped copying it to asset_exif.description in mid-2026.

Every image is judged once: the state file lists the asset ids already examined, so a
screenshot somebody unarchives by hand stays on the timeline.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from uuid import UUID

MARKER = "Screenshot"
_NAME = re.compile(r"screen[ _-]?shot", re.IGNORECASE)

# Also the guard on the UPDATE: 'timeline' keeps the locked folder, and anything the user
# moved while the files were being read, out of reach.
ELIGIBLE = """
      a."ownerId" = :'owner'::uuid
  AND a.type = 'IMAGE'
  AND a.visibility = 'timeline'
  AND a.status = 'active'
  AND a."deletedAt" IS NULL
  AND NOT a."isOffline"
"""

# A camera photo has a make. metadataExtractedAt says a missing make is really missing and
# not just unread yet.
CANDIDATES = f"""
SELECT coalesce(json_agg(t), '[]'::json) FROM (
  SELECT a.id, a."originalPath", a."originalFileName"
  FROM asset a
  JOIN asset_exif e ON e."assetId" = a.id
  JOIN asset_job_status s ON s."assetId" = a.id
  WHERE {ELIGIBLE}
    AND s."metadataExtractedAt" IS NOT NULL
    AND e.make IS NULL
  ORDER BY a."fileCreatedAt"
) t;
"""


def log(message: str) -> None:
    print(message, flush=True)


def psql(sql: str) -> str:
    """Run SQL as the immich role over the socket; raises if it fails.

    On stdin, not -c, because psql does not interpolate :'owner' in -c.
    """
    return subprocess.run(
        [
            "psql", "-X", "-A", "-t", "-q",
            "-v", "ON_ERROR_STOP=1",
            "-v", f"owner={os.environ['OWNER_ID']}",
            "-h", "/run/postgresql", "-U", "immich", "-d", "immich",
        ],
        input=sql,
        check=True,
        stdout=subprocess.PIPE,
        text=True,
    ).stdout


def query_candidates() -> list[dict]:
    return json.loads(psql(CANDIDATES))


def archive_assets(ids: list[str]) -> list[str]:
    """Archive the assets in one statement and return the ids that changed."""
    array = ",".join(str(UUID(i)) for i in ids)
    return psql(
        f"UPDATE asset a SET visibility = 'archive' WHERE {ELIGIBLE}"
        f" AND a.id = ANY ('{{{array}}}'::uuid[]) RETURNING a.id;"
    ).split()


def named_screenshot(filename: str) -> bool:
    return bool(_NAME.search(filename))


def read_comments(paths: list[str]) -> dict[str, str]:
    """UserComment by path. A file that could not be read is absent from the result."""
    if not paths:
        return {}
    # Exit status 1 only means that some file failed; the rest are still in the output.
    result = subprocess.run(
        ["exiftool", "-j", "-q", "-fast", "-UserComment", "-Error", "-@", "-"],
        input="\n".join(paths) + "\n",
        stdout=subprocess.PIPE,
        text=True,
    )
    return {
        f["SourceFile"]: str(f.get("UserComment", ""))
        for f in json.loads(result.stdout or "[]")
        if "Error" not in f
    }


def classify(rows: list[dict], comments: dict[str, str]) -> tuple[list, list, list]:
    """Split rows into (screenshots, others, unread)."""
    shots, others, unread = [], [], []
    for row in rows:
        comment = comments.get(row["originalPath"])
        if named_screenshot(row["originalFileName"]) or comment == MARKER:
            shots.append(row)
        elif comment is None:
            unread.append(row)
        else:
            others.append(row)
    return shots, others, unread


def load_state(path: Path) -> set[str]:
    try:
        return set(path.read_text().split())
    except FileNotFoundError:
        return set()


def save_state(path: Path, ids: set[str]) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text("".join(f"{i}\n" for i in sorted(ids)))
    tmp.replace(path)


def run(state: Path, dry_run: bool) -> None:
    checked = load_state(state)
    rows = [r for r in query_candidates() if r["id"] not in checked]
    comments = read_comments([r["originalPath"] for r in rows if not named_screenshot(r["originalFileName"])])
    shots, others, unread = classify(rows, comments)

    for row in unread:
        log(f"unreadable, will retry: {row['originalPath']}")

    if dry_run:
        for row in shots:
            log(f"would archive {row['id']} {row['originalFileName']}")
        log(f"dry run: {len(rows)} new images, {len(shots)} screenshots, {len(unread)} unreadable")
        return

    archived = archive_assets([r["id"] for r in shots]) if shots else []
    for asset_id in archived:
        log(f"archived {asset_id}")
    # Only after the commit, so a failed update is retried.
    if shots or others:
        save_state(state, checked | {r["id"] for r in shots + others})
    log(f"done: {len(rows)} new images, {len(archived)} archived, {len(unread)} unreadable")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="list the screenshots and change nothing")
    args = parser.parse_args()
    try:
        run(Path(os.environ["STATE_FILE"]), args.dry_run)
    except subprocess.CalledProcessError as error:
        log(f"{error.cmd[0]} failed with status {error.returncode}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
