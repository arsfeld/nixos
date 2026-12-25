#!/usr/bin/env python3
"""Move screenshots and photos taken as notes from the Immich timeline to its Archive.

A screenshot is an image with "screenshot" in its filename (old Android ones) or the
marker iOS writes into the file, EXIF UserComment = "Screenshot". The marker is read from
the file because Immich stopped copying it to asset_exif.description in mid-2026.

A note is a camera photo of a label, a document, a whiteboard, an error on a screen and so
on. Nothing in the file says so, so it is told by what it shows: Immich's CLIP embedding of
the photo is compared with the NOTE and PHOTO descriptions below, and it is a note when its
best NOTE match beats its best PHOTO match by NOTE_CUTOFF. Photos with a face, favourites
and photos in an album somebody made are never notes.

Every image is judged once by each pass: the state files list the asset ids already
examined, so an image somebody unarchives by hand stays on the timeline.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
import uuid
from pathlib import Path
from uuid import UUID

MARKER = "Screenshot"
_NAME = re.compile(r"screen[ _-]?shot", re.IGNORECASE)

# Immich's default model. It must be the one that made the embeddings in smart_search, and
# the cutoff only holds for it and for these descriptions: change any of them and check a
# dry run by eye again. On 2026-12-25 about 3 in 40 archived at 0.06 were real photos, and
# about 1 in 5 of those between 0.04 and 0.06 were debatable.
CLIP_MODEL = "ViT-B-32__openai"
CLIP_URL = "http://127.0.0.1:3003/predict"
NOTE_CUTOFF = 0.06
NOTE = [
    "a photo of a computer screen showing text",
    "a photo of an error message on a monitor",
    "a photo of a whiteboard with writing",
    "a photo of a product label with a serial number",
    "a photo of a document",
    "a photo of a receipt",
    "a photo of a paper form",
    "a close-up photo of a barcode",
    "a photo of a page of text",
    "a photo of a price tag in a store",
    "a photo of product packaging",
    "a photo of an electrical panel or wiring",
    "a photo of a device settings screen",
    "a photo of a business card",
    "a photo of handwritten notes",
    "a photo of a spare part or hardware",
]
PHOTO = [
    "a photo of a person",
    "a photo of a group of people",
    "a selfie",
    "a photo of a child",
    "a photo of a baby",
    "a photo of a dog or a cat",
    "a landscape photo",
    "a photo of a city street",
    "a photo of a building",
    "a photo of food on a table",
    "a photo of a party",
    "a travel photo",
    "a photo of nature",
    "a photo of the sky",
    "a photo of the inside of a home",
    "a photo of a museum or an artwork",
    "a photo of a concert",
    "a photo of a car",
    "a photo of a plant or flowers",
    "a photo of snow",
    "a photo of a beach",
    "a photo of a monument with a sign",
]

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

# Only photos Immich has finished with: embedded, and searched for faces. "Recents" and
# "Live Photos" are filled by the iPhone app on its own, so being in them means nothing.
NOTE_CANDIDATES = f"""
SELECT coalesce(json_agg(t), '[]'::json) FROM (
  SELECT a.id, a."originalFileName",
    (a."isFavorite"
      OR EXISTS (SELECT 1 FROM asset_face f WHERE f."assetId" = a.id)
      OR EXISTS (
        SELECT 1 FROM album_asset l JOIN album b ON b.id = l."albumId"
        WHERE l."assetId" = a.id AND b."albumName" NOT IN ('Recents', 'Live Photos')
      )) AS keep
  FROM asset a
  JOIN smart_search e ON e."assetId" = a.id
  JOIN asset_job_status s ON s."assetId" = a.id
  WHERE {ELIGIBLE}
    AND s."facesRecognizedAt" IS NOT NULL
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


def query_note_candidates() -> list[dict]:
    return json.loads(psql(NOTE_CANDIDATES))


def uuid_array(ids: list[str]) -> str:
    return "'{" + ",".join(str(UUID(i)) for i in ids) + "}'::uuid[]"


def archive_assets(ids: list[str]) -> list[str]:
    """Archive the assets in one statement and return the ids that changed."""
    return psql(
        f"UPDATE asset a SET visibility = 'archive' WHERE {ELIGIBLE}"
        f" AND a.id = ANY ({uuid_array(ids)}) RETURNING a.id;"
    ).split()


def embed(text: str) -> str:
    """The CLIP embedding of a description, from Immich's own machine learning service."""
    boundary = uuid.uuid4().hex
    fields = {"entries": json.dumps({"clip": {"textual": {"modelName": CLIP_MODEL}}}), "text": text}
    body = "".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
        for name, value in fields.items()
    )
    request = urllib.request.Request(
        CLIP_URL,
        f"{body}--{boundary}--\r\n".encode(),
        {"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    # The first request may have to load the model.
    with urllib.request.urlopen(request, timeout=120) as response:
        vector = json.loads(json.load(response)["clip"])
    return str([float(x) for x in vector])


def note_scores(ids: list[str]) -> dict[str, float]:
    """How much closer each photo is to its best NOTE than to its best PHOTO."""
    wanted = uuid_array(ids)
    prompts = ",".join(
        f"({note}, '{embed(text)}'::vector)"
        for note, texts in (("true", NOTE), ("false", PHOTO))
        for text in texts
    )
    # <=> is the cosine distance, so the photo's distance minus the note's is the score.
    return json.loads(
        psql(f"""
WITH prompt (note, v) AS MATERIALIZED (VALUES {prompts}),
score AS (
  SELECT e."assetId" AS id,
    min(e.embedding <=> p.v) FILTER (WHERE NOT p.note)
      - min(e.embedding <=> p.v) FILTER (WHERE p.note) AS score
  FROM smart_search e CROSS JOIN prompt p
  WHERE e."assetId" = ANY ({wanted})
  GROUP BY e."assetId"
)
SELECT coalesce(json_object_agg(id, score), '{{}}'::json) FROM score;
""")
    )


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


def run_notes(state: Path, dry_run: bool) -> None:
    checked = load_state(state)
    rows = [r for r in query_note_candidates() if r["id"] not in checked]
    to_score = [r["id"] for r in rows if not r["keep"]]
    scores = note_scores(to_score) if to_score else {}
    notes = [r for r in rows if scores.get(r["id"], 0) >= NOTE_CUTOFF]

    if dry_run:
        for row in notes:
            log(f"would archive note {row['id']} {scores[row['id']]:.3f} {row['originalFileName']}")
        log(f"dry run: {len(rows)} new photos, {len(notes)} notes")
        return

    archived = archive_assets([r["id"] for r in notes]) if notes else []
    for asset_id in archived:
        log(f"archived note {asset_id} {scores[asset_id]:.3f}")
    # Only after the commit, so a failed update is retried.
    judged = {r["id"] for r in rows if r["keep"] or r["id"] in scores}
    if judged:
        save_state(state, checked | judged)
    log(f"done: {len(rows)} new photos, {len(archived)} notes archived")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="list what would be archived and change nothing")
    args = parser.parse_args()
    state_dir = Path(os.environ["STATE_DIR"])
    status = 0
    # Apart, so that screenshots are still archived while the CLIP model is unavailable.
    for step, state in ((run, "checked"), (run_notes, "notes-checked")):
        try:
            step(state_dir / state, args.dry_run)
        except subprocess.CalledProcessError as error:
            log(f"{error.cmd[0]} failed with status {error.returncode}")
            status = 1
        except OSError as error:
            log(f"{state}: {error}")
            status = 1
    return status


if __name__ == "__main__":
    sys.exit(main())
