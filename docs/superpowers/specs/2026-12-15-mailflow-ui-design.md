# MailFlow UI proof of concept: design

Date: 2026-12-15. Status: approved in conversation, awaiting spec review.

## Why

MailFlow (`modules/hosts/galactica/services/mailflow.nix`, at `https://webmail.arsfeld.one`)
has the features we want (unified Gmail/IMAP inbox, AI summaries, Authelia sign-in) but a
dated look. Restyling it in place does not work:

- Its themes only swap about 17 CSS colour variables, and its admin "custom CSS" can reach
  little else, because the React frontend styles elements inline (about 2,660 `style={{…}}`
  against 75 `className`s). Spacing, density, radii and layout are out of reach.
- Patching its frontend means carrying patches against single files of 2,300 to 5,600 lines,
  in a project with 142 release tags and a release the day before this was written.

Its backend, though, is a clean REST API (234 routes) plus a websocket. This PoC is a
separate UI over that API, to find out whether a UI we own is worth continuing.

**Success:** it looks and feels like a calm native mail client (Apple Mail / Mimestream)
and is pleasant enough for daily reading and triage, on desktop and phone. Feature parity
with MailFlow is not a goal.

## Scope

In: unified inbox, accounts and folders, conversation view, AI summary, archive, delete,
star, read/unread, move, snooze, search, live updates.

Out: compose, reply and forward (they open MailFlow), settings and admin, rules and
categories, the GTD and template plugins, contacts, PWA and push, translations.

MailFlow stays deployed unchanged; its UI remains the fallback and the place for settings.

## Hosting and authentication

The PoC is served at **`https://webmail.arsfeld.one/next/`**, on MailFlow's own origin.
That origin is forced by MailFlow's backend:

- the session is a cookie on `webmail.arsfeld.one`, and every `/api` call must carry
  `X-Requested-With: MailFlow` (its CSRF guard, `backend/src/middleware/csrfGuard.js`);
- the websocket rejects any origin but `APP_URL` (`services/websocket.origin.test.js`);
- the OIDC callback returns to `APP_URL`.

On the same origin the PoC shares the existing session, so it has no login of its own: a
401 sends the browser to MailFlow's `/login`. **Known gap:** that page ignores a `next`
parameter and lands on MailFlow's own inbox after sign-in, so the user returns to `/next/`
by hand. The PoC still sends `next`, for the day MailFlow honours it.
Bearer API tokens (`mfat_…`) exist but are limited to an allowlist of routes, so they are
not usable for a full client.

## Architecture

- **Package:** `packages/mailflow-ui/` holds a standalone Svelte 5, Vite, TypeScript and
  Tailwind 4 app. `package.nix` builds it with `buildNpmPackage`, as `plab.ui` is built;
  `npm run check` (svelte-check) and `npm test` (vitest) run in `checkPhase`, so a failing
  test fails galactica's build. Vite `base` is `/next/`. No daisyUI: the look needs its
  own small token set (system font stack, light and dark from `prefers-color-scheme`, one
  accent).
- **Serving:** `modules/hosts/galactica/services/mailflow-ui.nix` adds a `/next/*` handler
  to the `webmail.arsfeld.one` vhost in galactica's Caddy: `file_server` from the package's
  store path, with `try_files {path} /index.html` for client routes. It must be matched
  before the gateway's catch-all `reverse_proxy`. If that cannot be done cleanly by adding
  to the generated vhost from outside `modules/media/`, the fallback is a small per-path
  route option on `media.services`, added in `modules/media/`. Nothing in `mailflow.nix`
  changes.
- **API client:** `src/lib/api.ts` is the only code that knows MailFlow's endpoints and
  response shapes. It calls `fetch('/api' + path)` with `credentials: 'include'` and the
  CSRF header, and throws a typed error carrying `status` and MailFlow's `error` text.
- **Live updates:** `src/lib/live.ts` opens `wss://<host>/ws` as MailFlow's frontend does
  (`hooks/useWebSocket.js`). On `new_messages`, `folder_updated`, `folder_counts`,
  `flags_synced`, `sync_complete` and `snooze_wakeup` it triggers a debounced refetch of
  the open list and the unread counts, rather than patching rows from event payloads. It
  reconnects with exponential backoff and exposes a connected flag.
- **State:** Svelte 5 runes in small modules: `session`, `mailboxes`, `messages`,
  `selection`. No state library.

### Endpoints used

| Purpose | Endpoint |
|---|---|
| Who am I | `GET /api/auth/me` |
| Accounts, folders | `GET /api/accounts`, `GET /api/accounts/:id/folders` |
| List, counts | `GET /api/mail/messages`, `GET /api/mail/unread-counts` |
| Conversation | `GET /api/mail/thread/:id`, `GET /api/mail/messages/:id/body` |
| Attachments, images | `GET /api/mail/messages/:id/attachments/:part`, `GET /api/mail/messages/:id/image` |
| Triage | `POST /api/mail/messages/bulk-read`, `bulk-star`, `bulk-archive`, `bulk-delete`, `bulk-move`; `POST /api/mail/messages/:id/snooze` |
| Search | `GET /api/search` |
| AI | `GET /api/ai/status`, `POST /api/ai/chat` with `purpose: 'summarize'` (streamed) |

Exact parameters and response shapes are read from MailFlow's `frontend/src/utils/api.js`
and `backend/src/routes/*.js` at implementation time and recorded as fixtures for the tests.
MailFlow builds the summary prompt in its frontend (`aiActions.js`); the PoC carries its own.

**Risk:** the API is unversioned and upstream releases often. `api.ts` contains the
exposure; how often it breaks is one of the things the PoC measures.

## Screens and behaviour

- **Layout:** three resizable panes. Sidebar: All Inboxes, then each account and its
  folders, unread counts in plain grey numbers. List: two-line rows (sender, time,
  subject, snippet), blue dot for unread, star when starred, grouped by conversation with
  a count. Reading pane: the conversation newest-last, older messages collapsed to one
  line, a quiet toolbar (archive, delete, star, mark unread, move, snooze).
- **Narrow screens:** below about 900 px, one pane at a time with a back button and swipe.
- **Message bodies:** HTML in an iframe with `sandbox` and no `allow-scripts`, sized to its
  content. Remote images are blocked until "Load images", through MailFlow's image endpoint.
  Attachments are chips that download through the attachment endpoint.
- **AI summary:** a "Summarize" button at the top of a conversation streams into a card; not
  stored. Hidden when `/ai/status` says AI is off.
- **Triage:** optimistic updates, rolled back with a toast if the API refuses; Undo toast
  after archive and delete; opening a message marks it read; click, Shift-click and
  Cmd/Ctrl-click select. Keys: `j`/`k` move, `e` archive, `#` delete, `s` star, `u` toggle
  unread, `/` search, `Enter` open, `Esc` back.
- **Search:** a field above the list; results show in the same list.
- **Reply / Forward:** open `https://webmail.arsfeld.one/` in a new tab. MailFlow has no
  URL deep link to a message, so it opens on the inbox.

## Errors

- 401: redirect to MailFlow's `/login`.
- 423 (MailFlow's screen lock): a "MailFlow is locked" panel with a link to MailFlow.
- Websocket down: small offline dot, reconnect with backoff; the list still works and
  refreshes on window focus.
- Anything else: a toast with MailFlow's error text.

## Testing

- **vitest, gating the build:** the API client against recorded fixtures, optimistic update
  and rollback, conversation grouping, keyboard handling, body preparation (no scripts run,
  remote images blocked).
- **Before calling it done:** Playwright against the Vite dev server with the API mocked by
  the same fixtures, producing screenshots of desktop and phone widths for review; then a
  manual pass on the real `/next/` after `just deploy galactica`.
