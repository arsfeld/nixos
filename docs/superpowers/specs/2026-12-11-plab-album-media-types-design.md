# plab: count each album's videos and images, and drop image-only albums

## Goal

`/albums` should list only albums that hold at least one video. An album with only images
is of no interest and should not appear. Today plab cannot tell the two apart: the album
index's search card gives a total file count and nothing else, so `external_release`
holds `files` but no split.

Success: after a curated run, every album on `/albums` either has a counted video or has
not been counted yet, and each counted card reads "12 videos · 3 images" instead of
"15 files".

## Decisions

- **Image-only albums are dropped**, not hidden behind a toggle.
- **An album not yet counted is shown** (a new one, or one whose album page failed to
  load). It disappears once a count says it has no video. Nothing is lost while the file
  host is down.
- **Counted cards show the split**; uncounted ones keep "N files".
- **plab now reads album pages on the file host**, which it used to avoid on purpose. It
  reads the HTML listing only. It never streams, downloads or resolves a file. The file host's address
  still reaches plab only through the album links the index returns; no hostname or
  site-specific term enters this repository (fixtures use `files.example`).

## What the album page offers (measured 2026-12-11)

- Every file card carries a badge whose class is `type-Video`, `type-Image`,
  `type-Audio` or `type-File` (the class attribute ends `… rounded type-<Kind>`). The same
  class names also appear in an inline stylesheet (`.type-Image{…}`) and in a script
  (`querySelector('.type-Image')`), so a parser must match the badge element, not the
  bare class name.
- The badge is not reliable for every video: in a 14-file album, 13 cards were
  `type-Video` and one `.avi` was `type-File`. The card's file name (with extension) is in
  the card's text.
- Pages hold 100 files and take `?page=N`; the page carries links to the other pages.
  In the 742-file album, page 1 and page 2 each held 100 files, none shared.
- 369 albums are stored today, 19,953 files in total; counting all of them once is
  roughly 450 to 500 page requests.

## Design

### Parsing: `src/album_files.rs`

A new module, beside `albums.rs` (which stays the index's parser).

```rust
pub enum FileKind { Video, Image, Other }

pub struct FilePage {
    pub files: Vec<FileKind>,   // one per file card, in page order
    pub pages: Option<u32>,     // highest page number linked from the page; None: one page
}

pub fn parse(html: &str) -> FilePage;
```

A card's kind: `type-Video` is Video; `type-Image` is Image; `type-File` whose name ends
in a video extension (`mp4 m4v mov webm mkv avi wmv flv mpg mpeg ts`, case-insensitive)
is Video; everything else (Audio, other File) is Other.

`FilePage::looks_broken()` is true when no card was read: an album page always lists at
least one file, so zero cards means the layout changed or the page is an error page.

### Counting

```rust
pub struct MediaCount { pub videos: u32, pub images: u32 }

impl AlbumFiles {   // reqwest client, same settings as AlbumIndex (Mozilla UA, 30 s)
    pub async fn count(&self, href: &str, delay: Duration) -> anyhow::Result<MediaCount>;
}
```

`count` fetches `href`, reads `pages`, then fetches `href?page=2 … N`, sleeping `delay`
before each extra request. Any HTTP error, or any page that `looks_broken()`, fails the
whole count: a partial count could call an album image-only when its videos sit on a
later page. The page count is capped at 50 (5,000 files, beyond the largest album seen),
which bounds what one album can cost.

### Storage: `schema_v16.sql`

```sql
ALTER TABLE external_release ADD COLUMN videos INTEGER;
ALTER TABLE external_release ADD COLUMN images INTEGER;
ALTER TABLE external_release ADD COLUMN counted_files INTEGER;
```

All three NULL means uncounted. `counted_files` is the index's `files` value at the time
of the count. `External` gains `videos: Option<u32>`, `images: Option<u32>`,
`counted_files: Option<u32>`, and the DB gains `set_media_count(id, count, files)`.
`upsert_external` leaves the three columns alone.

An album needs counting when `counted_files` is NULL or differs from its current `files`.
That covers a new album and one that gained files on the index since it was counted
(possibly a video).

### Curated job: `album_hits` in `src/curated.rs`

After the album's `upsert_external`, and before the `first_seen` cutoff check, so that
an album that ages out is not counted for nothing:

1. Skip counting if the album is older than the cutoff (it is dropped anyway).
2. If it needs counting, sleep `ctx.delay`, then `count`. On success store it; on failure
   log `album files: count failed for <id>: <err>` (the guid, never the name) and carry on.
3. If the stored row now has `videos == Some(0)`, `continue`: the album is not pushed to
   `hits` or `topics`.

An album is counted at most once per run even when several terms find it (`kept`
already deduplicates topics; the count check is by stored `counted_files`, which the
first count sets).

The first run after the change costs about 10 minutes more than usual; later runs only
count new or changed albums.

### API and UI

- `TopicDto` gains `videos: Option<u32>` and `images: Option<u32>`, filled for albums
  from `External`.
- `ui/src/lib/types.ts` gains the two fields; `format.ts` gains
  `mediaLabel(videos, images)` giving "12 videos · 3 images", "1 video" (no image part
  when there are no images). `Card.svelte` uses it when `videos` is set, else `filesLabel`.

### The documented rule

The header comment of `src/albums.rs` ("plab never streams, downloads or resolves
anything on the file host") changes to say plab reads album pages to count file types
and never streams or downloads a file. `album_files.rs` opens with the same rule.

## Error handling

| Case | Result |
|------|--------|
| File host unreachable, HTTP error, timeout | Count fails, album stays uncounted and listed, retried next run |
| Album page layout changes (no cards) | Same, and the warning names the changed layout |
| Album deleted on the host (404) | Same: shown until it ages out of the cutoff |
| Album grows on the index | `files` differs from `counted_files`: recounted |
| More than 50 pages | Counts the first 50 pages; an album that large with no video in them is treated as image-only |

## Testing

- `album_files.rs`: fixture `tests/fixtures/album_page.html` (fictional names,
  `files.example`), with Video, Image and Audio badges, a `type-File` `.avi`, the inline
  stylesheet and script that mention the class names, and pagination links. Tests: kinds
  per card, File-with-video-extension is Video, stylesheet/script mentions are not
  cards, page count read, an empty page looks broken.
- wiremock: `count` fetches pages 1..N and sums them; a failing page 2 fails the count.
- DB: `set_media_count` round-trips; `upsert_external` keeps the counts; needs-counting
  is true for NULL and for a changed `files`.
- Curated: with a mocked index and file host, an image-only album is dropped, an album
  with one video is kept, an album whose count fails is kept and stays uncounted.
- UI: `mediaLabel` cases in `format.test.ts`.

## Out of scope

- Re-counting albums whose file count never changes (an index count is the only signal).
- Any use of the counts beyond this filter and the card label.
