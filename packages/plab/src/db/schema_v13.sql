-- Sprite embeddings for auto-tagging, and the tags the job wrote per scene.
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
