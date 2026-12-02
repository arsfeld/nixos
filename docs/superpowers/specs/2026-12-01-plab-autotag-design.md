# plab auto-tagging from sprites

Date: 2026-12-01. Package: `packages/plab`. Host: galactica, plus a Modal GPU endpoint.
Proof of concept: `packages/plab/poc/sprite_tags.py`.

## Goal

Scenes that stash-box never matched (new downloads named only by the LLM filename parse,
`llm-identified`) carry few or no tags, so they are invisible to tag filters and to the
taste profile. Tag them automatically, the way the library is already tagged, from what
the video shows.

Success: a gap scene ends up with roughly ten tags, about two in three of which agree with
how the library would tag it, with no manual step; every tag written is identifiable and
removable in bulk.

## What the proof of concept measured

On galactica's Stash (v0.32.0), 2026-12-01: 1,261 scenes, 1,191 with a sprite and at least
one tag from the vocabulary (the 261 tags on at least 10 scenes). A Stash sprite is a grid
of 81 frames sampled across the whole video; `thumbs.vtt` gives each frame's cell.

200 scenes held out (each with at least 3 vocabulary tags), the rest used for training;
every setting chosen by cross-validation on the training scenes only. Score: tags agreeing
with the scene's existing ones.

| Approach | Precision | Recall | F1 |
|---|---|---|---|
| Qwen3-VL-8B reads the sprite, picks from the vocabulary (zero-shot) | 0.12 | 0.16 | 0.13 |
| Clipstral, one 16-frame clip spread over the video, per-tag classifier | 0.48 | 0.58 | 0.52 |
| Clipstral, all 81 frames as 16-frame clips, mean, per-tag classifier | 0.52 | 0.57 | **0.54** |
| Clipstral, mean of the 81 frames' image embeddings, per-tag classifier | 0.51 | 0.57 | 0.54 |

- The vision chat model cannot learn the library's conventions from tag names; a classifier
  trained on the library's own tags can. The chat model is dropped.
- Per-tag cutoffs did not beat one global cutoff; stronger regularization (C = 0.01-0.02)
  won throughout.
- "Precision" counts every tag a scene lacks as wrong, so real precision is higher.

Trade-off for the chosen embedding (C = 0.01, held-out scenes):

| Cutoff | Precision | Recall | Tags per scene | Scenes left with none |
|---|---|---|---|---|
| 0.20 | 0.50 | 0.59 | 20.6 | 0 |
| 0.30 | 0.59 | 0.50 | 14.7 | 0 |
| 0.40 | 0.64 | 0.41 | 11.1 | 0 |
| 0.50 | 0.69 | 0.34 | 8.4 | 6 of 200 |

Cost: embedding the whole library took ~1,050 GPU-seconds on a Modal L4 (~$0.25); a new
scene is about a second.

## Design

### Where the work happens

Modal does only the GPU step: sprite in, vector out. Everything that knows tag names
(vocabulary, labels, training, decisions, writes) is plab, in Rust, on galactica. Labels
never leave the house, retraining needs no remote call, and the embedding provider can be
replaced by changing one URL. Only sprites are sent out.

### The embed endpoint: `packages/plab/modal/embed.py`

- Modal app `plab-embed`, one class on an L4, scaled to zero (`scaledown_window` 120 s),
  model weights cached in the Modal volume `hf-cache`.
- Model: Mistral Multimodal Embed, `mistralai/mistral-multimodal-embed-1B`, loaded through
  transformers 4.57 with `trust_remote_code`, bf16, image processor at `size=224`.
- `POST /embed`, JSON `{"sprite": <base64 JPEG>, "cells": [[x, y, w, h], ...]}`. The cells
  are cut out in order and split into consecutive 16-frame clips (a trailing remainder is
  dropped; fewer than 16 cells: one clip spread over them, repeating frames); the clip
  embeddings are averaged and L2-normalized. Answer `{"model": "<id>", "vector": [1024
  floats]}`.
- Auth: `Authorization: Bearer <token>`, compared in constant time against the Modal
  secret `plab-embed` (`PLAB_EMBED_TOKEN`); anything else is 401. The same 256-bit token is
  `plab-embed-token` in `secrets/sops/galactica.yaml`.
- Deployed by hand from raider with `just plab::embed-deploy` (new `just/plab.just`):
  Modal CLI pinned through `uvx modal==1.7.0`, credentials exported from
  `modal-token-id`/`modal-token-secret` in `secrets/sops/raider.yaml`; the recipe also
  creates or updates the `plab-embed` Modal secret from galactica's token. Nix does not
  build it: the image is built by Modal.

### plab: `src/autotag/`

- `embed.rs`: the client. Fetches the sprite and `thumbs.vtt` from Stash, parses the
  `#xywh=` cells, posts them, validates the answer (1,024 finite floats). At most 4
  requests in flight; 120 s timeout per request (a cold start loads the model).
- `train.rs`: per tag, L2-regularized logistic regression on standardized vectors (mean and
  standard deviation from the training scenes), hand-written on `ndarray` (gradient descent
  to convergence; no new solver dependency). `C` is fixed at 0.01. Cutoff: 5-fold
  cross-validated probabilities over the training scenes; the lowest cutoff on a 0.025 grid
  whose micro-precision reaches the target (0.65). Returns the fitted model, the cutoff and
  the CV precision and recall at it.
- `select.rs`: pure selection over Stash scenes.
  - Vocabulary: tags on at least 10 training scenes, minus `llm-identified`, `auto-tagged`,
    Stash identify's skip tags (`Defaults::skip_tags`), and tags with Stash's
    `ignore_auto_tag` set.
  - Training scenes: at least one vocabulary tag, and no `auto-tagged` marker, so the model
    never learns from its own output.
  - Gap scenes: no stash-box ID, fewer than 3 vocabulary tags, no `auto-tagged` marker, and
    a vector.
- `mod.rs`: the job.

### The job: `autotag`, daily at 05:00 UTC

After the 04:00 identify sweep, clear of the 06:00 refresh and the 07:00 curated job.
`plab autotag` runs it once (recorded like any job); `--dry-run` does everything but the
writes and prints what it would write.

1. Embed every scene with a sprite whose vector is missing or whose sprite changed: the
   stored `sprite_key` differs from the last path segment of the sprite URL Stash reports
   (`<oshash>_sprite.jpg`, so it changes with the file). Nothing is downloaded to check.
2. Build the vocabulary and training set. Fewer than 200 training scenes: stop, write
   nothing, record why.
3. Train; if no cutoff reaches the target, stop, write nothing, record why.
4. For each gap scene, predict; if any tag clears the cutoff, update the scene in Stash with
   its existing tag ids plus the predicted ones plus `auto-tagged` (created on first use),
   and record it in `autotag`. A scene with nothing above the cutoff is left alone and
   tried again on the next run.
5. Record on the jobs page: scenes embedded, embed failures, training scenes, vocabulary
   size, cutoff, CV precision and recall, scenes tagged, tags written.

A scene is tagged once. The retrain each run is the only state the model has: no weights
are stored. To have a scene re-tagged, remove its `auto-tagged` marker in Stash (and,
if wanted, the tags); the next run treats it as a gap again.

### Database: schema v13

```sql
CREATE TABLE scene_embedding (
    scene_id    TEXT PRIMARY KEY,
    model       TEXT NOT NULL,
    sprite_key  TEXT NOT NULL,   -- last path segment of the sprite URL
    vector      BLOB NOT NULL,   -- 1024 little-endian f32
    embedded_at INTEGER NOT NULL
);
CREATE TABLE autotag (
    scene_id     TEXT PRIMARY KEY,
    tags         TEXT NOT NULL,  -- JSON array of tag names written
    cutoff       REAL NOT NULL,
    cv_precision REAL NOT NULL,
    written_at   INTEGER NOT NULL
);
```

A vector from a different `model` than the endpoint now reports is treated as missing, so
changing the model re-embeds the library on the next run.

### Configuration

`PLAB_EMBED_URL` and `PLAB_EMBED_TOKEN_FILE` (the sops secret, owned by the media user).
With either unset the job is not scheduled and `plab autotag` says so. The plab module in
`modules/hosts/galactica/services/plab/default.nix` exports both.

## Errors

- Modal unreachable, 401, or a malformed answer on every request: the job fails (and
  retries at the next slot); nothing is written from a stale or partial model. Individual
  embed failures are counted and the scene is retried next run.
- A scene whose sprite or `thumbs.vtt` is missing (generate has not run, 404) is skipped.
- A Stash write failure for one scene is logged and counted; the rest continue.

## Testing

Rust, with the existing fake Stash and `wiremock`:

- `train`: recovers separable synthetic data; standardization uses training statistics
  only; the cutoff search returns the lowest grid value meeting the target and `None` when
  none does.
- `select`: vocabulary exclusions (markers, skip tags, `ignore_auto_tag`), training scenes
  exclude the marker, gap rules (stash-box ID, 3 vocabulary tags, marker, no vector).
- `embed`: request shape, bearer token, vtt cell parsing, rejection of wrong-length or
  non-finite vectors.
- The job against a fake Stash and a fake endpoint: existing tags kept, marker added,
  `autotag` row recorded, dry run writes nothing, too few training scenes writes nothing.
- The endpoint: a test request against the deployed app after `just plab::embed-deploy`.

One-off, before enabling the job (not committed, since it needs the library's real tags):

- Parity: Rust training against scikit-learn on the PoC's cached embeddings
  (`~/.cache/plab-sprite-tags/clip.npz`), same split; F1 and precision at the chosen cutoff
  within ±0.01.
- `plab autotag --dry-run` on galactica, checked by eye for a handful of gap scenes.

## Out of scope

Similarity search and taste ranking from the stored vectors. The table makes them possible;
nothing here builds them.

## Addendum 2026-12-02: per-tag precision floor and pruning

A wrong tag about a person was reported on the first backfill. Measured on the cached
embeddings (cutoff 0.45, held-out folds), the median tag's own precision is 0.60 and 56 tags
sit below 0.5. A floor on each tag's own precision trades recall for precision:

| Floor | Tags eligible | Precision | Recall | Tags/scene | Scenes with none |
|---|---|---|---|---|---|
| none | 262 | 0.69 | 0.43 | 9.5 | 0% |
| 0.6 | 76 | 0.74 | 0.35 | 7.1 | 1% |
| **0.7** | 46 | 0.78 | 0.25 | 5.0 | 2% |
| 0.75 | 26 | 0.82 | 0.14 | 2.5 | 6% |

Chosen: **0.7**.

- **Eligibility.** After the cutoff is chosen as before, a tag is eligible when, over the
  5-fold CV probabilities at that cutoff, it was predicted at least 5 times and its own
  precision is ≥ 0.7 (`TAG_PRECISION_FLOOR`, `TAG_MIN_PREDICTED`). The job writes eligible
  tags only. `tag_stats` in `autotag_run` gains `eligible` (bool) per tag; the page shows it.
- **Pruning, one-off: `plab autotag --prune [--dry-run]`.** Trains as a run does (no embedding
  of new scenes, no writes of new tags), then, under the identify pass lock and from a fresh
  read of the scenes, removes from each auto-tagged scene every tag the job wrote (per its
  `autotag` row) that is now ineligible and still on the scene. Tags the scene had before, or
  added by hand, are never touched. Removed names move from the row's `tags` to a new
  `pruned` column (JSON array) with `pruned_at`. A scene left with no auto-written tags also
  loses the `auto-tagged` marker, so the next run treats it as a gap again (with the floor).
  The run is recorded as a job run named `autotag-prune` (not in a dry run). The page shows
  pruned tags greyed out.

## Addendum 2026-12-02 (b): per-tag cutoffs and top-up

After the floor and prune, auto-tagged scenes had a median of 3 tags (stash-box-matched
scenes: 15), 38% with two or fewer. One global cutoff (chosen for 0.65 overall) followed by
the 0.7 floor is stricter than 0.7 for most tags it keeps and shuts out tags that would pass
at a higher cutoff. Measured on held-out folds (sprites, C = 0.01):

| | Eligible tags | Precision | Recall | Tags/scene | Scenes ≤ 2 tags |
|---|---|---|---|---|---|
| global cutoff + 0.7 floor | ~46 | 0.78 | 0.25 | 5.0 | 35% |
| **per-tag cutoff, bar 0.7** | 82 | 0.70 | 0.32 | 6.7 | 12% |

Chosen: per-tag cutoffs with bar 0.7. This replaces the global cutoff and the floor.

- **Eligibility and cutoff per tag.** From the 5-fold CV probabilities: a tag's cutoff is the
  lowest grid value (0.05 + 0.025k, up to 0.875) at which it is predicted at least 5 times
  (`TAG_MIN_PREDICTED`) with precision ≥ 0.7 (`TAG_PRECISION_FLOOR`); a tag with no such
  cutoff is ineligible. The global 0.65 cutoff search (`choose_cutoff`, `TARGET_PRECISION`) is
  removed. No eligible tag at all → the run writes nothing and records why.
- **Recorded stats.** `tag_stats` gains each tag's `cutoff` (null when ineligible); its
  precision/recall are at its own cutoff. `autotag_run.cutoff` is left NULL from now on;
  `cv_precision`/`cv_recall` are micro-averaged over eligible tags at their own cutoffs. The
  page shows each tag's cutoff in the tags table and drops the single run cutoff.
- **Writes.** Gap scenes: as before, with each tag tested against its own cutoff.
- **Top-up, every run.** Scenes that already have an `autotag` row (marker present) also get
  eligible predicted tags they lack, except tags removed by hand — a name in the row's `tags`
  that the scene no longer has — which are never written again. Added names are appended to
  the row's `tags` (scores merged; `pruned` untouched; a pruned name written again moves back
  to `tags`). Same lock and fresh re-read as gap writes. This replaces "a scene is tagged
  once": scenes keep gaining tags as the model improves, never losing any.
- **Prune** keeps its meaning with the new eligibility (ineligible = no per-tag cutoff).
