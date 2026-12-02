-- One row per non-dry auto-tag run, and which run wrote each scene's tags with what score.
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
