# plab auto-tag page

Date: 2026-12-02. Package: `packages/plab`. Host: galactica. Builds on
`2026-12-01-plab-autotag-design.md` (the `autotag` job, its `autotag` table and `Report`).

## Goal

Make auto-tagging observable from plab: how each run went, how good the model is per tag,
which scenes it tagged with what and how sure it was, and which of its tags were later
removed by hand in Stash (the only feedback signal there is).

## Data: schema v14

```sql
CREATE TABLE autotag_run (
    id            INTEGER PRIMARY KEY,
    finished_at   INTEGER NOT NULL,
    embedded      INTEGER NOT NULL,
    embed_failed  INTEGER NOT NULL,
    skipped       INTEGER NOT NULL,
    training      INTEGER NOT NULL,
    vocab         INTEGER NOT NULL,
    cutoff        REAL,              -- NULL when the run stopped before choosing one
    cv_precision  REAL,
    cv_recall     REAL,
    tagged        INTEGER NOT NULL,
    tags_written  INTEGER NOT NULL,
    write_failed  INTEGER NOT NULL,
    record_failed INTEGER NOT NULL,
    stopped       TEXT,              -- why nothing was written, or NULL
    tag_stats     TEXT NOT NULL      -- JSON [{tag_id, name, support, precision, recall}], [] if not trained
);
ALTER TABLE autotag ADD COLUMN run_id INTEGER;   -- NULL for rows written before v14
ALTER TABLE autotag ADD COLUMN scores TEXT;      -- JSON {tag name: probability}, NULL before v14
```

- Every non-dry run of the job inserts one `autotag_run` row at the end, including runs that
  stopped (too few training scenes, no cutoff) and runs that failed after embedding (the
  error text in `stopped`). Dry runs record nothing.
- Per-tag stats come from the same 5-fold CV probabilities the cutoff is chosen from, at the
  chosen cutoff: `support` = positives among training scenes, `precision`/`recall` per tag
  (precision NULL when the tag is never predicted). `train::Trained` gains
  `per_tag: Vec<TagCv { support: usize, precision: Option<f64>, recall: f64 }>` in column
  order.
- Each written scene's row carries its `run_id` and the probability of every predicted tag.

## API: `GET /api/autotag`

```json
{
  "enabled": true,
  "nextRun": 1764738000,
  "runs": [ { "id", "finishedAt", "embedded", "embedFailed", "skipped", "training", "vocab",
              "cutoff", "cvPrecision", "cvRecall", "tagged", "tagsWritten", "writeFailed",
              "recordFailed", "stopped" } ],          // newest first, at most 30
  "tagStats": [ { "tagId", "name", "support", "precision", "recall",
                  "written", "removed" } ],           // latest trained run; written/removed over all rows
  "scenes": [ { "scene": SceneDto, "writtenAt", "runId",
                "tags": [ { "name", "score", "removed" } ] } ]   // newest first
}
```

- `enabled` is whether the daemon schedules the job (embed endpoint configured); `nextRun`
  is the next 05:00 UTC slot.
- `removed`: a written tag (by name, looked up to its current id) the scene no longer has in
  Stash now. A tag deleted from Stash entirely counts as removed. A scene deleted from Stash
  is listed without a `scene` (its row stays).
- Scenes come from one Stash query for the listed ids, through the existing `scene_dto`, so
  cards look like everywhere else in plab.

## Page: `/autotag`, tab "Auto-tag" (after "Grabs")

1. **Status line**: enabled or not, last run (relative time, and `stopped` reason if any),
   next run, totals (scenes tagged, tags written, removed by hand and the share removed).
2. **Runs**: a compact table of the runs: when, embedded/failed, training, cutoff, CV
   precision/recall, tagged, tags written, failures, stopped.
3. **Tags**: a sortable table: tag, times written, removed by hand, CV precision, CV recall,
   support. Default sort: times written. Clicking a tag filters the scene grid to it.
4. **Scenes**: the existing `SceneCard` grid, each with its written tags as pills showing the
   score as a percentage (`–` before v14); removed tags struck through. Newest first.

The page reloads on the `jobs` live event for `autotag` the way the jobs page does, if the
existing event stream carries one; otherwise on navigation only.

## Testing

- db: run insert/list round trip; `autotag` rows with and without `run_id`/`scores`.
- train: `per_tag` support/precision/recall on a hand-built 4×2 case.
- job: a real run inserts one `autotag_run` with the Report's numbers and tag stats; a
  stopped run inserts one with `stopped`; a dry run inserts none; written rows carry
  `run_id` and scores.
- route: fake Stash with a scene that lost one written tag → `removed: true` for it only;
  a deleted scene → no `scene`; empty database → empty lists.
- UI: the existing vitest setup for the page's pure helpers (removed share, sorting), and a
  production build of the app.
