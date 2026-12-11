# plab album media types Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Count each album's videos and images from its pages on the file host, store the counts, drop image-only albums from `/albums`, and label counted cards "12 videos · 3 images".

**Architecture:** A new `src/album_files.rs` parses an album page and counts a whole album over its `?page=N` pages. The curated job's `album_pass` counts albums that are new or whose index file count changed, stores the counts in three new `external_release` columns, and skips albums counted with zero videos. The API and the Svelte card show the split.

**Tech Stack:** Rust (tokio, reqwest, regex, rusqlite, wiremock in tests), Svelte + vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-plab-album-media-types-design.md`

## Global Constraints

- Work on `master` in `/home/arosenfeld/Code/nixos`; no branches or worktrees. Commits: `<type>(galactica): <subject>`, never mention Claude.
- No real hostname, site name or real file name in the repo: fixtures use `files.example`, `cdn.example` and invented names.
- plab reads album page HTML only; it never streams, downloads or resolves a file.
- Video extensions (case-insensitive): `mp4 m4v mov webm mkv avi wmv flv mpg mpeg ts`.
- At most 50 pages per album (`MAX_PAGES = 50`).
- Requests to the file host are `ctx.delay` apart (1 s in production), same client settings as `AlbumIndex` (UA `Mozilla/5.0`, 30 s timeout).
- Logs name an album by its guid (the album id), never its name.
- Rust tests: `cd packages/plab && cargo test <filter>`. UI: `cd packages/plab/ui && npm run check && npm test`.

## Review Focus

1. **A count interrupted part-way** (page 3 of 8 fails): nothing is stored, so the album is not called image-only on evidence from its first pages. Test in Task 2 (`a_failing_later_page_fails_the_count`) and Task 4 (`an_album_whose_count_fails_is_kept_uncounted`).
2. **The class names in the stylesheet and script** (`.type-Image{…}`, `querySelector('.type-Image')`) must not count as files. Test in Task 1 (`style_and_script_mentions_are_not_cards`).
3. **An album found by two `%` terms in one run** is fetched from the file host once, not twice. Test in Task 4 (`an_album_found_twice_is_counted_once`).
4. **An album that gains files on the index** is recounted and comes back if it now has a video. Test in Task 4 (`an_image_only_album_that_grows_is_recounted`).
5. **A re-upsert by the next run** must not wipe the stored counts. Test in Task 3 (`upsert_keeps_the_counts`).

---

### Task 1: Parse an album page

**Files:**
- Create: `packages/plab/src/album_files.rs`
- Create: `packages/plab/tests/fixtures/album_page.html`
- Modify: `packages/plab/src/main.rs` (add `mod album_files;` beside `mod albums;`)
- Modify: `packages/plab/src/albums.rs:1-4` (header comment)

**Interfaces:**
- Produces: `pub enum FileKind { Video, Image, Other }` (derive `Debug, Clone, Copy, PartialEq, Eq`); `pub struct FilePage { pub files: Vec<FileKind>, pub pages: Option<u32> }` with `pub fn looks_broken(&self) -> bool` (true when `files` is empty); `pub fn parse(html: &str) -> FilePage`.

Real page structure (measured): each file is
`<div class="relative group/item theItem" style="…" title="<file name>">` containing
`<span class="absolute … rounded type-<Kind>" …>` where Kind is `Video`, `Image`, `Audio`
or `File`. Page links are `<a href="?page=N">`. The page also has an inline
`<style>` with `.theItem{…}` and `.type-Image{background:…}` rules, and a `<script>` with
`querySelector('.type-Image')`.

- [ ] **Step 1: Write the fixture** `tests/fixtures/album_page.html`: a page with the
  `<style>` and `<script>` mentions above, and five cards in this order:
  `clip one.mp4` badged `type-Video`; `still.png` badged `type-Image`;
  `old clip.AVI` badged `type-File`; `song.mp3` badged `type-Audio`;
  `notes.txt` badged `type-File`. Page links `?page=2` and `?page=3`.
  Invented names only.

- [ ] **Step 2: Write the failing tests** in `album_files.rs`'s `mod tests`:

```rust
#[test]
fn every_card_is_read_in_order() {
    let p = parse(&fixture("album_page.html"));
    assert_eq!(p.files, vec![FileKind::Video, FileKind::Image, FileKind::Video, FileKind::Other, FileKind::Other]);
    assert_eq!(p.pages, Some(3));
    assert!(!p.looks_broken());
}

#[test]
fn style_and_script_mentions_are_not_cards() {
    // Only the five badged cards count, though `type-Image` appears three more times.
    assert_eq!(parse(&fixture("album_page.html")).files.len(), 5);
}

#[test]
fn a_single_page_album_has_no_page_count() {
    let html = fixture("album_page.html").replace("?page=", "?nopage=");
    assert_eq!(parse(&html).pages, None);
}

#[test]
fn a_page_without_cards_looks_broken() {
    assert!(parse("<html><body>gone</body></html>").looks_broken());
}
```

- [ ] **Step 3: Run** `cargo test album_files` — expected FAIL (module missing).

- [ ] **Step 4: Implement `parse`.** One regex per card:
  `(?s)class="[^"]*\btheItem\b[^"]*"[^>]*\btitle="([^"]*)".*?\brounded type-(\w+)"`
  (the `title=` and the badge make it a card; the stylesheet `.theItem{` has neither).
  Kind: `Video` → Video, `Image` → Image, `File` with a video extension (decode HTML
  entities in the title, take the text after the last `.`, lowercase) → Video, else
  Other. `pages`: the maximum of `href="\?page=(\d+)"`, None when absent.
  Module header comment: plab reads an album page on the file host to count its file
  types; it never streams, downloads or resolves a file. Change `albums.rs`'s header
  sentence "plab never streams, downloads or resolves anything on the file host" to
  "plab reads the file host's album pages only to count their file types
  (`album_files`) and never streams, downloads or resolves a file".

- [ ] **Step 5: Run** `cargo test album_files` — expected PASS.

- [ ] **Step 6: Commit** `feat(galactica): parse file types from a plab album page`.

---

### Task 2: Count a whole album

**Files:**
- Modify: `packages/plab/src/album_files.rs`

**Interfaces:**
- Consumes: `parse`, `FilePage`, `FileKind` (Task 1).
- Produces: `#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub struct MediaCount { pub videos: u32, pub images: u32 }`; `pub struct AlbumFiles` with `pub fn new() -> AlbumFiles` and `pub async fn count(&self, href: &str, delay: std::time::Duration) -> anyhow::Result<MediaCount>`; `pub const MAX_PAGES: u32 = 50;`.

- [ ] **Step 1: Write the failing wiremock tests.** Serve `album_page.html` at `/a/X`
  (no `page` param) and page variants at `/a/X?page=2`, `?page=3` (e.g. the fixture with
  its cards replaced so page 2 holds one Video and page 3 one Image).

```rust
#[tokio::test]
async fn count_sums_every_page() {
    // page 1: 2 videos, 1 image; page 2: 1 video; page 3: 1 image
    assert_eq!(files.count(&href, Duration::ZERO).await.unwrap(), MediaCount { videos: 3, images: 2 });
    // and asked for page=2 and page=3 exactly once each
}

#[tokio::test]
async fn a_failing_later_page_fails_the_count() { /* page 2 answers 503 → Err */ }

#[tokio::test]
async fn a_broken_later_page_fails_the_count() { /* page 2 has no cards → Err */ }

#[tokio::test]
async fn pages_beyond_the_cap_are_not_fetched() {
    // page 1 links ?page=80: pages 2..=50 are requested, 51 is not
}
```

- [ ] **Step 2: Run** `cargo test album_files` — expected FAIL.

- [ ] **Step 3: Implement.** Client as in `AlbumIndex::new`. Page N > 1 is `href` with
  `page=N` appended through `url::Url::query_pairs_mut`. Fetch page 1, then for
  `2..=pages.unwrap_or(1).min(MAX_PAGES)` sleep `delay` and fetch. `error_for_status`,
  and `anyhow::bail!` on a page that `looks_broken()` ("album page N has no files; has
  its layout changed?"). Sum Video and Image; Other is ignored.

- [ ] **Step 4: Run** `cargo test album_files` — expected PASS.

- [ ] **Step 5: Commit** `feat(galactica): count a plab album's videos and images over its pages`.

---

### Task 3: Store the counts

**Files:**
- Create: `packages/plab/src/db/schema_v16.sql`
- Modify: `packages/plab/src/db/mod.rs` (`MIGRATIONS` gains `include_str!("schema_v16.sql")`)
- Modify: `packages/plab/src/db/external.rs`

**Interfaces:**
- Consumes: `crate::album_files::MediaCount` (Task 2).
- Produces: `External` gains `pub videos: Option<u32>, pub images: Option<u32>, pub counted_files: Option<u32>`; `External::needs_count(&self) -> bool` (`counted_files.is_none() || counted_files != files`); `Db::set_media_count(&self, id: u64, count: MediaCount, files: u32) -> Result<()>`.

- [ ] **Step 1: Write `schema_v16.sql`**: a comment (all three NULL = not counted;
  `counted_files` is the index's `files` when counted, so a change means recount) and
  three `ALTER TABLE external_release ADD COLUMN … INTEGER;` for `videos`, `images`,
  `counted_files`.

- [ ] **Step 2: Write the failing tests** in `external.rs`'s tests:

```rust
#[test]
fn a_new_album_needs_counting_and_a_counted_one_does_not() {
    // upsert album with files 3 → needs_count() true, videos None
    // set_media_count(id, MediaCount { videos: 2, images: 1 }, 3)
    // → (videos, images, counted_files) == (Some(2), Some(1), Some(3)), needs_count() false
}

#[test]
fn upsert_keeps_the_counts() {
    // after set_media_count, upsert the same album again with files 3 → counts unchanged
}

#[test]
fn a_changed_file_count_needs_counting_again() {
    // counted at 3, re-upserted with files 4 → needs_count() true, old counts still stored
}
```

- [ ] **Step 3: Run** `cargo test external` — expected FAIL.

- [ ] **Step 4: Implement.** Add the three columns to the `externals_where` SELECT and
  mapping; `upsert_external`'s `DO UPDATE` stays as it is (it does not name them);
  `set_media_count` is one `UPDATE external_release SET videos = ?, images = ?,
  counted_files = ? WHERE id = ?`.

- [ ] **Step 5: Run** `cargo test` (whole crate: the migration runs in every DB test) — expected PASS.

- [ ] **Step 6: Commit** `feat(galactica): store plab album video and image counts`.

---

### Task 4: Count during the curated job and drop image-only albums

**Files:**
- Modify: `packages/plab/src/curated.rs` (`Elsewhere`, `album_pass`)
- Modify: `packages/plab/src/commands.rs:136-146` (build `AlbumFiles` when an album index is configured)
- Test: `packages/plab/src/plab_tests.rs` (album tests near line 1843)

**Interfaces:**
- Consumes: `AlbumFiles::count`, `MediaCount` (Task 2); `External::needs_count`, `Db::set_media_count`, `External.videos` (Task 3).
- Produces: `Elsewhere` gains `pub files: Option<&'a AlbumFiles>` (None: albums are never counted, so all are listed, as today). `album_pass` gains a `files: Option<&AlbumFiles>` parameter.

- [ ] **Step 1: Write the failing tests** in `plab_tests.rs`. Add an `Env::curated_albums_counted(&lab, &index, &files, now)` beside `curated_albums` (which passes `files: None`). Build an index page from `tests/fixtures/albums_search.html` with `https://files.example` replaced by the mock server's URI, so its album hrefs (`/a/AbC123`, `/a/Def_456`) are served by the same mock; serve album pages there.

```rust
#[tokio::test]
async fn an_image_only_album_is_dropped_and_one_with_a_video_kept() {
    // AbC123: one Video card; Def_456: only Image cards
    // album_hits() titles == ["Alpha One & Two"]
    // db.external(id of Def_456): videos == Some(0), images == Some(n)
}

#[tokio::test]
async fn an_album_whose_count_fails_is_kept_uncounted() {
    // Def_456 answers 503 → both albums listed; Def_456's counted_files is None
}

#[tokio::test]
async fn a_counted_album_is_not_fetched_again() {
    // two runs; each album page requested once in total
}

#[tokio::test]
async fn an_album_found_twice_is_counted_once() {
    // filter "[Group A]\n%Alpha\n%Beta\n", both searches return the same page
    // → each album page requested once
}

#[tokio::test]
async fn an_image_only_album_that_grows_is_recounted() {
    // run 1: Def_456 "1 file", images only → dropped
    // run 2: index says "2 files", album page now has a Video → listed
}

#[tokio::test]
async fn an_aged_out_album_is_not_counted() {
    // first seen at NOW, run at NOW + 33 days with counts cleared → no album page request
}
```

For the last test, the simplest setup is a first run with `files: None` at `NOW`, then
a counted run at `NOW + 33 * 86400`.

- [ ] **Step 2: Run** `cargo test album` — expected FAIL (field/parameter missing).

- [ ] **Step 3: Implement in `album_pass`**, after `upsert_external` and the
  `first_seen` read:
  1. `if first_seen < cutoff { continue; }` (as now, moved before counting).
  2. If `files` is Some and the stored row `needs_count()`: sleep `ctx.delay`, `count(&a.href, ctx.delay)`; on Ok `set_media_count(id, c, a.files)`; on Err `warn!("album files: count failed for {}: {err:#}", a.id)`.
  3. Re-read the row; if `videos == Some(0)`, `continue` (no hit, no topic).
  Keep the rest of the loop as it is. Pass `elsewhere.files` through from `run_curated`.
  Update existing `Elsewhere { … }` literals (tests, commands.rs) with `files`.
  In `commands.rs`, `let files = albums.as_ref().map(|_| AlbumFiles::new());` and pass `files.as_ref()`.

- [ ] **Step 4: Run** `cargo test` — expected PASS, including the existing album tests unchanged.

- [ ] **Step 5: Commit** `feat(galactica): drop image-only albums from plab's curated list`.

---

### Task 5: Show the split on album cards

**Files:**
- Modify: `packages/plab/src/api.rs` (`TopicDto` ~line 153, its fill ~line 366)
- Modify: `packages/plab/src/api_tests.rs`
- Modify: `packages/plab/ui/src/lib/types.ts:41`
- Modify: `packages/plab/ui/src/lib/format.ts:41`, `ui/src/lib/format.test.ts`
- Modify: `packages/plab/ui/src/components/Card.svelte:104`

**Interfaces:**
- Consumes: `External.videos`, `External.images` (Task 3).
- Produces: JSON fields `videos: number | null`, `images: number | null` on topics; `mediaLabel(videos: number, images: number | null): string`.

- [ ] **Step 1: Write the failing tests.** In `api_tests.rs`, an album external with
  `videos: Some(12), images: Some(3)` yields a `TopicDto` with those values, and a
  torrent yields `None` for both. In `format.test.ts`:

```ts
expect(mediaLabel(12, 3)).toBe('12 videos · 3 images');
expect(mediaLabel(1, 1)).toBe('1 video · 1 image');
expect(mediaLabel(2, 0)).toBe('2 videos');
expect(mediaLabel(1, null)).toBe('1 video');
```

- [ ] **Step 2: Run** `cargo test api` and `cd ui && npm test` — expected FAIL.

- [ ] **Step 3: Implement.** `TopicDto` gains `pub videos: Option<u32>, pub images: Option<u32>` (doc: an album's counts; None until counted), filled `ext.and_then(|e| e.videos)` and likewise; set them to `None` wherever else a `TopicDto` is built. `types.ts` gains both fields. `Card.svelte`: `{topic.videos != null ? mediaLabel(topic.videos, topic.images) : filesLabel(topic.files ?? 0)} · first seen …`.

- [ ] **Step 4: Run** `cargo test` and `cd ui && npm run check && npm test` — expected PASS.

- [ ] **Step 5: Commit** `feat(galactica): show plab album video and image counts`.

---

### Task 6: Build and hand over

- [ ] **Step 1:** `cd /home/arosenfeld/Code/nixos && just fmt` and `cd packages/plab && cargo clippy --all-targets -- -D warnings`; fix anything, commit `chore(galactica): …` if needed.
- [ ] **Step 2:** `nix build .#nixosConfigurations.galactica.config.system.build.toplevel` (niced, alone) — expected success; plab's cargo and UI tests run in its build.
- [ ] **Step 3:** Stop and ask the user before pushing or deploying galactica. After a deploy, the next 07:00 UTC curated run (or a manual one) does the first count; check `journalctl -u plab` for `album files:` warnings and that `/albums` shows "N videos · M images" labels.
