-- An album's file types, counted from its pages on the file host. All three NULL: not
-- counted (yet). counted_files: the index's `files` when it was counted, so a change in
-- that count means the album is counted again.
ALTER TABLE external_release ADD COLUMN videos INTEGER;
ALTER TABLE external_release ADD COLUMN images INTEGER;
ALTER TABLE external_release ADD COLUMN counted_files INTEGER;
