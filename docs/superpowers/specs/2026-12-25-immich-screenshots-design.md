# Archive screenshots in Immich

Date: 2026-12-25. Status: implemented.

## Goal

Screenshots leave the Immich timeline on their own. They move to Immich's Archive, where
they stay searchable and stay in any album they belong to.

Decisions:

- Existing screenshots are archived as well as new ones.
- Only alex's account is touched, never Camille's.
- Being in an album does not exempt a screenshot.
- Archived screenshots should not go to Google Photos through the Pixel sync.
- The job runs hourly, not every 10 minutes as first proposed.

## What was measured (Immich 3.4.2, 2026-12-25)

- 242 of alex's timeline images carry the iOS marker, EXIF `UserComment` = `Screenshot`,
  including PNGs and JPEGs uploaded this month.
- 91 timeline images have "screenshot" in the filename or path, mostly older Android ones.
  The overlap with the 242 was not counted, so the backlog is at most 333.
- Immich's own `asset_exif.description` holds `Screenshot` for some uploads up to July 2026
  and for none of the marked files uploaded since August. Immich's built-in workflows can
  filter on that field but not on `UserComment`, so a workflow would miss recent screenshots.
- About 3,700 of alex's 45,847 timeline images have no camera make. Only those are candidates.

## Design

A new module, `modules/hosts/galactica/services/immich-screenshots/`: `default.nix`,
`archive.py` and `test_archive.py`. It is Python, like `immich-pixel-sync` beside it, because
it only wraps `psql` and `exiftool`.

**Schedule.** `immich-screenshots.service` is a oneshot with no timer of its own.
`immich-pixel-sync.service`, which runs hourly, gets `wants` and `after` on it, so
screenshots are archived just before each sync selects its photos. If archiving fails, the
sync still runs.

**Selection.** Assets that meet all of these:

- owned by alex, type `IMAGE`, visibility `timeline`, status `active`, not deleted or offline
- `asset_job_status.metadataExtractedAt` is set, so the camera make is known
- `asset_exif.make` is null
- not already in the state file

Of those, a screenshot is an image whose filename matches `screen[ _-]?shot`
(case-insensitive) or whose `UserComment` is exactly `Screenshot`. The filename is
`originalFileName`; the path is not matched. One `exiftool` process reads all the candidates.
Screen recordings are videos and are left alone.

**Archiving.** One transaction sets `asset.visibility = 'archive'` for the screenshots,
repeating the owner, `timeline` and not-deleted conditions in the `UPDATE` so that a change
made meanwhile wins. The job connects over the local socket as the `immich` role, as
`immich-tv-frame` does, so no API key exists. The `asset_updatedAt` trigger is expected to
advance `updateId`, which is what the mobile apps sync on; the rollout confirms it.

**State.** `/var/lib/immich-screenshots/checked` lists the asset IDs already examined. It is
replaced atomically, and only after the transaction commits. An examined image is never
looked at again, so a screenshot that is unarchived by hand stays on the timeline. Losing the
file only means that everything is examined again, which would re-archive those.

**Failures.** A missing or unreadable file is logged, left out of the state file and retried
on the next run. A database error fails the unit and changes nothing.

**Output.** Each run logs its counts and the IDs it archived, which is enough to undo a run.
`immich-screenshots --dry-run` lists what would be archived and writes neither the database
nor the state file.

## Pixel sync

`immich-pixel-sync` selects only `timeline` assets, so it needs no query change. Archived
screenshots leave its staging folder, and so the Pixel. Copies already in Google Photos are
expected to stay there. An upload whose metadata Immich has not finished extracting when the
hourly run starts can still be staged once. If the first run removes more than half of the
staged set, the sync's shrink guard stops it; check the dry run against the 30-day window
before deciding on `immich-pixel-sync --force`.

## Testing and rollout

- Unit tests, wired into `checks.x86_64-linux` next to `immich-pixel-sync-test`: filename and
  marker matching, near misses, unreadable files staying unexamined, state round trip, state
  unchanged when the database write fails, and dry run writing nothing.
- Before deploying, the script was dry-run on galactica from a temporary copy: 3,718
  candidates, 332 screenshots, 1 file missing on disk, about a minute. 28 of the 332 were
  from the last 30 days, against 189 staged files, so the shrink guard is not in play.
- Deployed in one step, already hooked to the sync. Check that the count matches, that
  `updateId` advanced, that other accounts are unchanged, and that an unarchived screenshot
  survives a second run.

## Addition: photos taken as notes

Added the same day. Camera photos of labels, documents, receipts, price tags, whiteboards and
error screens are archived too. They carry a camera make and no marker, so the first pass
never sees them; a second pass, `run_notes` in `archive.py`, tells them by content.

- **Score.** Immich's stored CLIP embedding is compared with 16 descriptions of notes and 22 of
  real photos, embedded by Immich's own machine learning service on port 3003. The score is the
  best note similarity minus the best photo similarity; 0.06 and up is a note.
- **Measured on 2026-12-25.** The three photos that prompted this score 0.089 to 0.108, and
  older photos with the same filenames -0.074 to -0.038. Of 40 random faceless photos per band,
  about 3 were wrong at 0.06 and up, and about 1 in 5 debatable from 0.04 to 0.06.
- **Never notes.** Photos with a detected face, favourites, and photos in an album. "Recents"
  and "Live Photos" do not count as albums: the iPhone app fills them on its own, and "Recents"
  held one of the three examples. Without the face rule, family and event photos were caught.
- **Waiting.** A photo is judged only once it has an embedding and `facesRecognizedAt` is set,
  so a new one can reach the Pixel before it is archived.
- **State.** `/var/lib/immich-screenshots/notes-checked`, separate from the first pass's
  `checked`. Each photo is judged once, so one unarchived by hand stays on the timeline.
- **Failures.** The passes are independent: with the CLIP service down, screenshots are still
  archived, the unit fails visibly, and the notes wait for the next run.
- **Backlog.** The dry run found 409 of 43,870 photos in 4 seconds.

## Out of scope

Screen recordings, Camille's account, a separate screenshots album, and guessing from image
dimensions.
