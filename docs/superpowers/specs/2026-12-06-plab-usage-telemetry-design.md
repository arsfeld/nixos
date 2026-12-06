# plab usage telemetry

## Goal

Find out which parts of plab's web UI are actually used, so the UI can be streamlined
later on evidence rather than memory. After a few weeks of use, one page answers, for every
feature: how often (7 / 30 / 90 days, all time), when last, and which features were never
touched at all.

## Constraints

- **Fully local.** Events are rows in plab's own `/var/lib/plab/state.db`. Nothing leaves
  galactica; no third-party script, no external endpoint.
- **Never in the way.** A tap never waits on telemetry, and a telemetry failure is never
  shown. Dropping events on failure is acceptable.
- **Web UI only.** The CLI, the scheduled jobs (already in the `jobs` table) and the tailnet
  stream listener are out of scope.
- **Coarse.** Events record *that* a feature was used and from where, never *what for*: no
  search text, no filter values, no tag names, no scene or topic ids.
- **Kept forever.** A single user produces tens of thousands of small rows a year; there
  is no pruning.

## Approach

Named events from one typed catalog. Each instrumented control calls `track('<name>')`,
and the router records view changes on its own. Every event name is a member of a single
TypeScript union, so a typo fails `svelte-check`, and the catalog is what lets the page
list features with zero uses. Names are stable identifiers, decoupled from UI copy.

Rejected: a global click listener (names drift with the UI, and a feature never clicked is
never seen, so there is no "never used" list); inferring use from API requests (blind to
filters, sorting and view switches, which are client-only).

## Storage

`src/db/schema_v16.sql`, added to `MIGRATIONS` in `src/db/mod.rs`:

```sql
CREATE TABLE usage_event (
  id    INTEGER PRIMARY KEY,
  at    INTEGER NOT NULL,      -- unix seconds, stamped by the server on receipt
  name  TEXT    NOT NULL,
  props TEXT                   -- JSON object, or NULL
);
CREATE INDEX usage_event_name_at ON usage_event(name, at);
```

The server stamps `at`: events reach it at most ~10 s after they happen, which is
irrelevant at the granularity the page shows, and it avoids trusting device clocks.

`src/db/usage.rs` (re-exported from `db`):

- `usage_insert(&[(String, Option<String>)], at)`: one transaction per batch.
- `usage_summary(now) -> Vec<UsageRow>`: per name, counts over 7 / 30 / 90 days and all
  time, `last_at`, and `daily`: 90 per-day counts (oldest first, UTC days; plab has no
  time-zone handling anywhere else, and a sparkline does not need local midnight).
- `usage_since() -> Option<i64>`: the earliest `at`, so the page can say how long
  telemetry has been running.

## Server

`src/web/usage_routes.rs`, dispatched from `handle` in `src/web.rs` like the other route
modules:

- `POST /api/usage` with body `{"events": [{"name": "...", "props": {...}}]}`.
  - Body capped at 16 KiB, at most 100 events per batch.
  - `name` must match `^[a-z0-9_.-]{1,64}$`; `props`, when present, must be a JSON object
    whose serialized form is at most 512 bytes. A batch containing any invalid event is
    rejected whole with 400 (only a buggy client sends one, and a loud test failure beats
    a silent partial write).
  - Answers 204. The body is parsed as JSON whatever its content type, because
    `navigator.sendBeacon` with a string body sends `text/plain`.
- `GET /api/usage` returns `{"now": <unix>, "since": <unix or null>, "rows": [UsageRow...]}`.

The server does not know the catalog. It accepts any well-formed name; the page splits
names into known (in the catalog) and retired (in the data but no longer in the catalog,
after a rename or removal), so history survives renames.

## Client

`ui/src/lib/usage.ts`:

- `CATALOG`: a const object mapping area to event names, from which the `UsageEvent` union
  type is derived. It is the single list of tracked features.
- `track(name: UsageEvent, props?: Record<string, string>)`: appends to an in-memory queue,
  automatically adding `from` (the current route's view) and `w` (`narrow` below 768 px
  viewport width, else `wide`, so the page can tell phone use from desktop use).
- Flush: every 10 s if the queue is non-empty, via `fetch(..., {keepalive: true})`; and on
  `visibilitychange` to `hidden` and `pagehide`, via `navigator.sendBeacon`. A failed flush
  drops the batch. The queue is capped at 100 events; past that, the oldest are dropped.
- The flush function and the queue are plain, testable code; only the timer and the event
  listeners are installed from `main.ts`.

### Catalog

Every event also carries `from` and `w`. Extra props are listed where they exist.

| Area | Event | Where | Extra props |
|---|---|---|---|
| view | `view.<view>` for daily, watchlist, votes, video, indexers, albums, games, grabs, autotag, assistant, jobs, search | router: initial load, `go`, `popstate` | none |
| scene | `scene.vote_up`, `scene.vote_down` | `VoteButtons` | none |
| scene | `scene.watch_add`, `scene.watch_remove` | `WatchButton` | none |
| scene | `scene.add` | `AddButton` | none |
| scene | `scene.delete` | `DeleteButton`, on the confirming press | none |
| scene | `scene.gallery` | `Card` image buttons | none |
| scene | `scene.stream` | `Card` "Stream ▶" (topic and its alternatives) | none |
| scene | `scene.tag` | `TagPill` | none |
| player | `player.file`, `player.copy_url`, `player.stop` | `Player` | none |
| filter | `filter.toggle` | `FilterState.toggle` | `key` |
| filter | `filter.select` | `FilterBar` select `onchange` | `key` |
| filter | `filter.tag_add`, `filter.tag_remove` | `FilterState.toggleTag` / `addTag` | none |
| filter | `filter.clear` | `FilterState.clear` | none |
| search | `search.submit` | `FilterBar` search form | none |
| daily | `daily.refresh`, `daily.expand` | `DailyView` | none |
| votes | `votes.tab` | `VotesView` tabs | `tab` |
| assistant | `assistant.send`, `assistant.retry`, `assistant.delete` | `AssistantView` | none |
| assistant | `assistant.open` | navigating to `/assistant/<id>` | none |
| autotag | `autotag.sort`, `autotag.pick_tag`, `autotag.more` | `AutotagView` | `key` on sort |
| global | `global.reload` | `NewReleasesPill` | none |

`filter.*` events are recorded in `FilterState`'s mutating methods rather than at each call
site, so the bar, the tag pills on cards and any future control all count without extra
lines. `key` is the filter's name (`hide`, `new`, `studio`, `tags`, …), never its value. The select
handler goes on the `<select>` in `FilterBar` because selects write `fs.st` through
`bind:value`, not through a method.

`TagPill` calls `fs.toggleTag`, so a pill tap produces both `scene.tag` and
`filter.tag_add` (or `filter.tag_remove`). That is intended: the first says where the tap
came from, the second what it did to the filters.

The Usage page itself is not tracked, so reading the numbers does not change them.

## Usage page

Route `/usage` (`{view: 'usage'}` in `route.ts`), a "Usage" tab at the end of the navbar,
component `UsageView.svelte`, data from `GET /api/usage` (store `usage.svelte.ts`, loaded
on entering the view; no SSE).

- **Per area**, a table of its known events: name, 7 d, 30 d, 90 d, all time, last used
  (relative, via the existing `format.ts` helpers), and a 90-day sparkline (inline SVG,
  one path, no chart library). Sorted by 30-day count, descending.
- **Never used**: catalog events with no rows, grouped by area. This is the main input for
  streamlining.
- **Retired**: names in the data that are not in the catalog, with their counts.
- A header line states since when data exists (`since`), so "never used" is read against
  how long telemetry has run.
- A `narrow` / `wide` / both switch filters the counts by the `w` prop. This requires the
  summary to be split by `w`, so `UsageRow` carries counts per `w` value
  (`{narrow: {...}, wide: {...}}`) and the page sums them for "both".

## Error handling

- Telemetry never surfaces an error in the UI. A failed POST or beacon drops its batch.
- A 400 from `POST /api/usage` is logged to the browser console (it means a client bug).
- A database error on insert answers 500 and is logged by the daemon; plab carries on.
- `GET /api/usage` failing shows the page's usual error state, like the other views.

## Testing

- **Rust** (`src/web_tests.rs`, `src/db` tests): a valid batch is stored with the
  server's time; invalid name, oversized props, oversized batch and non-object props are
  rejected whole; `text/plain` bodies are accepted; `since` is the earliest event; the summary's windows, `last_at`,
  per-`w` split and 90-day series are correct around day boundaries; migration v16 applies
  to a v15 database.
- **Vitest** (`ui/src/lib/usage.test.ts`): `track` adds `from` and `w`; the queue cap drops
  the oldest; flush sends the batch and empties the queue; a failed flush drops it;
  known / never used / retired are split correctly from a summary and the catalog.
- **Type check**: `svelte-check` fails on any `track()` call with a name outside the
  catalog.
- **By hand after deploy**: use plab for a minute on raider and on a phone, open `/usage`,
  and see the events with the right `from` and `w`.

## Out of scope

- CLI, scheduled jobs, API request logging.
- Exporting the data; the page and `state.db` are enough.
- Any automatic recommendation of what to remove.
