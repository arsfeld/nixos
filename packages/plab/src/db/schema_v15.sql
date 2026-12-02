-- Auto-written tags `plab autotag --prune` removed for falling under the per-tag precision
-- floor: they move from `tags` to `pruned` (JSON array of names), NULL until a prune.
ALTER TABLE autotag ADD COLUMN pruned TEXT;
ALTER TABLE autotag ADD COLUMN pruned_at INTEGER;
