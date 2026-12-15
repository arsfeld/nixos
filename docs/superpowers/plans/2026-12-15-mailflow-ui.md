# MailFlow UI PoC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Svelte reading-and-triage UI for MailFlow, served at `https://webmail.arsfeld.one/next/` over MailFlow's existing API and session.

**Architecture:** A static Svelte 5 app (`packages/mailflow-ui`, built with `buildNpmPackage`) that talks only to MailFlow's `/api` and `/ws` on the same origin. galactica's Caddy serves the build at `/next/*` by adding a `handle_path` block to the gateway-generated `webmail.arsfeld.one` vhost; MailFlow is unchanged.

**Tech Stack:** Svelte 5 (runes), Vite 8, TypeScript, Tailwind 4 (`@tailwindcss/vite`), vitest + jsdom, Playwright (preinstalled, screenshots only), Nix `buildNpmPackage`, Caddy.

**Spec:** `docs/superpowers/specs/2026-12-15-mailflow-ui-design.md`

**Upstream reference:** MailFlow source at `github.com/maathimself/mailflow` (clone it read-only into the scratchpad). The files that define the contract: `frontend/src/utils/api.js`, `frontend/src/hooks/useWebSocket.js`, `frontend/src/aiActions.js`, `backend/src/routes/mail.js`, `backend/src/routes/search.js`, `backend/src/routes/ai.js`.

## Global Constraints

- Served under Vite `base: '/next/'`; every asset and route lives below `/next/`.
- Every `/api` request: `credentials: 'include'` and header `X-Requested-With: MailFlow`.
- No login UI: a 401 redirects to `/login` (MailFlow's), a 423 shows the "MailFlow is locked" panel.
- No daisyUI and no state library; Svelte 5 runes only.
- Look: Apple Mail / Mimestream. System font stack (`-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif`), light and dark from `prefers-color-scheme`, one accent (`#0a84ff` dark, `#007aff` light), unread shown as a blue dot, counts as plain grey numbers.
- Narrow breakpoint: below 900 px, one pane at a time.
- Message HTML renders in `<iframe sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox">` (never `allow-scripts`) via `srcdoc`.
- `npm run check` and `npm test` gate the Nix build (`doCheck = true`), as in `packages/plab/package.nix`.
- Nothing in `modules/hosts/galactica/services/mailflow.nix` or `modules/media/` changes.
- Commits: conventional, scope `galactica`; commit to master.

## Review Focus

1. **A conversation whose messages span accounts or folders in the unified inbox** — triage acts on every id in the group, and the thread fetch passes `unified=true`. Test in Task 3 (`groupConversations` + `archive` on a two-account group).
2. **A bulk action the server only partly applies** (`updated`/`archived`/`moved`/`deleted` lists shorter than the ids sent, or `noArchiveFolder` non-empty) — the rows not applied are restored and a toast says so. Test in Task 3.
3. **Hostile HTML in a body** (`<script>`, `onload=`, `<meta http-equiv=refresh>`, remote `<img>`, `<link rel=stylesheet href=http…>`) — nothing executes and nothing remote loads until "Load images". Test in Task 4.
4. **Session expiry mid-use** — any 401 from any call redirects once to `/login?next=/next/…` and does not loop. Test in Task 2.
5. **The websocket closing repeatedly** (bridge restart, laptop sleep) — backoff caps at 30 s, a successful open resets it, and the offline dot clears. Test in Task 5.

---

## File structure

```
packages/mailflow-ui/
  package.nix                 Nix build (buildNpmPackage, checkPhase gates)
  package.json, package-lock.json, index.html, vite.config.ts, svelte.config.js, tsconfig.json
  src/
    main.ts                   mounts App
    app.css                   Tailwind import + design tokens (CSS variables, light/dark)
    App.svelte                three-pane shell, responsive switching, global keys
    lib/
      types.ts                Account, Folder, Message, Thread, Body, UnreadCounts
      api.ts                  the only code that knows endpoints; ApiError; streamSummary
      session.svelte.ts       me, ai status, locked flag
      mailboxes.svelte.ts     accounts, folders, unread counts, current mailbox
      messages.svelte.ts      list, conversation grouping, optimistic triage + undo
      selection.svelte.ts     selected/opened ids, range + toggle select
      live.ts                 websocket + backoff
      body.ts                 prepareBody(): srcdoc builder
      keys.ts                 keyToAction(): pure keymap
      toasts.svelte.ts        toast queue
    components/
      Sidebar.svelte, MessageList.svelte, MessageRow.svelte, Conversation.svelte,
      MessageView.svelte, MessageBody.svelte, Toolbar.svelte, SummaryCard.svelte,
      SearchField.svelte, Toasts.svelte, LockedPanel.svelte
  tests/
    fixtures/*.json           recorded response shapes
    *.test.ts                 vitest
  scripts/shots.mjs           Playwright screenshots against vite dev + fixtures
modules/hosts/galactica/services/mailflow-ui.nix   Caddy /next/ handler
```

---

### Task 1: Package scaffold and Nix build

**Files:**
- Create: `packages/mailflow-ui/{package.json,index.html,vite.config.ts,svelte.config.js,tsconfig.json,src/main.ts,src/App.svelte,src/app.css,tests/smoke.test.ts,package.nix}`
- Generated: `packages/mailflow-ui/package-lock.json`

**Interfaces:**
- Produces: `pkgs.mailflow-ui` (a directory containing `index.html` and `assets/`), auto-loaded by `lib.packagesFromDirectoryRecursive`.

- [ ] **Step 1:** Create `package.json` mirroring `packages/plab/ui/package.json` scripts (`dev`, `build`, `check` = `svelte-check --tsconfig ./tsconfig.json --fail-on-warnings`, `test` = `vitest run`) with devDependencies `@sveltejs/vite-plugin-svelte`, `@tailwindcss/vite`, `svelte`, `svelte-check`, `tailwindcss`, `typescript`, `vite`, `vitest`, `jsdom`. No runtime dependencies.
- [ ] **Step 2:** `vite.config.ts`: `base: '/next/'`, svelte + tailwind plugins, `test: { environment: 'jsdom' }`, dev `server.proxy` for `/api` and `/ws` to `process.env.MAILFLOW_DEV_TARGET` only when set (used by nobody in CI; handy locally).
- [ ] **Step 3:** `src/app.css`: `@import "tailwindcss";` plus the tokens as CSS variables under `:root` and `@media (prefers-color-scheme: dark)`: `--bg`, `--bg-sidebar`, `--bg-selected`, `--bg-hover`, `--fg`, `--fg-secondary`, `--fg-tertiary`, `--separator`, `--accent`, with the font stack and accents from Global Constraints. `App.svelte` renders a placeholder three-column grid.
- [ ] **Step 4:** `tests/smoke.test.ts`: mounts `App` with `mount()` into jsdom and asserts a `[data-pane="list"]` element exists.
- [ ] **Step 5:** `cd packages/mailflow-ui && npm install && npm run check && npm test` → both pass; commit the lock file.
- [ ] **Step 6:** `package.nix`: copy plab's `ui` derivation (fileset of the files above plus `tests`), `pname = "mailflow-ui"`, `doCheck = true` with the same `checkPhase`, `installPhase` copies `dist` to `$out`. Set `npmDepsHash = lib.fakeHash`, build, paste the hash it reports.
- [ ] **Step 7:** `git add -A packages/mailflow-ui` then `nix build .#mailflow-ui` → `result/index.html` exists and references `/next/assets/`.
- [ ] **Step 8:** Commit `feat(galactica): scaffold mailflow-ui, a Svelte UI over MailFlow's API`.

### Task 2: Types, API client and fixtures

**Files:**
- Create: `src/lib/types.ts`, `src/lib/api.ts`, `tests/fixtures/{me,accounts,folders,messages-unified,messages-threaded,thread,body,unread-counts,search,ai-status,bulk-archive-partial}.json`, `tests/api.test.ts`

**Interfaces:**
- Produces (all in `api.ts`):
  - `class ApiError extends Error { status: number; code?: string }`
  - `api.me(): Promise<Me>`; `api.aiStatus(): Promise<{ enabled: boolean }>` (map from whatever `/ai/status` returns; read `routes/ai.js:181`)
  - `api.accounts(): Promise<Account[]>`; `api.folders(accountId: string): Promise<Folder[]>`
  - `api.messages(p: { accountId?: string; folder?: string; offset?: number; limit?: number; threaded?: boolean }): Promise<{ messages: Message[]; total: number }>` — omitting `accountId` is the unified inbox; default `folder` `INBOX`, `limit` 50.
  - `api.thread(threadId: string, opts: { folder?: string; unified?: boolean }): Promise<Message[]>` — `GET /mail/thread?id=…`
  - `api.body(id: string, remoteImages = false): Promise<Body>` — `GET /mail/messages/:id/body[?remoteImages=1]`
  - `api.unreadCounts(): Promise<UnreadCounts>` (`{ total, byAccount }`)
  - `api.search(q: string, accountId?: string): Promise<Message[]>`
  - `api.bulkRead(ids, read)`, `api.bulkStar(ids, starred)` → `{ updated: string[] }`; `api.bulkArchive(ids)` → `{ archived: string[]; noArchiveFolder: string[] }`; `api.bulkDelete(ids)` → `{ deleted: string[] }`; `api.bulkMove(ids, folder)` → `{ moved: string[] }`; `api.snooze(id, until: Date)` → `{ until: string }`
  - `streamSummary(text: string, onDelta: (full: string) => void, signal?: AbortSignal): Promise<string>`
  - `attachmentUrl(id: string, part: string): string`
  - `onUnauthorized` / `onLocked` hooks: `setAuthHandlers({ unauthorized: () => void; locked: () => void })`
- `Message` carries at least: `id, account_id, account_name, account_color, folder, thread_id, subject, from_name, from_email, to_addresses, date, snippet, is_read, is_starred, has_attachments`. `Body` carries `html, text, attachments, hasBlockedRemoteImages`.

- [ ] **Step 1:** Write the fixtures from the upstream route handlers' `res.json(...)` shapes (`mail.js:227` list, `:385` thread, `:636`/`:658` body, `:443` unread counts, `:2225` archive; `search.js`; `ai.js:181`), with two accounts and a three-message thread spanning both.
- [ ] **Step 2: Failing tests** in `tests/api.test.ts` with a stubbed `fetch`:
  - `sends the CSRF header and cookies`: every call's init has `credentials: 'include'` and `headers['X-Requested-With'] === 'MailFlow'`.
  - `unified list omits accountId`: `api.messages({})` requests `/api/mail/messages?folder=INBOX&limit=50&offset=0` (order-insensitive params, no `accountId`).
  - `thread id rides in the query`: `api.thread('<a/b@x>', { unified: true })` requests `/api/mail/thread?id=%3Ca%2Fb%40x%3E&unified=true`.
  - `401 calls unauthorized once`: two concurrent calls answered 401 invoke the handler exactly once and both reject with `ApiError` status 401.
  - `423 calls locked`.
  - `error text`: a 409 `{error:'Nope', code:'x'}` rejects with message `Nope`, `code` `x`.
  - `streamSummary parses SSE`: chunks `data: {"choices":[{"delta":{"content":"Hel"}}]}\n` split mid-line, then `data: [DONE]\n` → resolves `"Hello…"`, `onDelta` called with growing text; body `{ messages: [{ role: 'user', content: SUMMARIZE_PROMPT + '\n\n' + text }], purpose: 'summarize' }`; `data: {"error":"off"}` rejects with `off`.
  - `summary input is capped`: a 40 000-char text is cut so `content.length <= 32000`.
- [ ] **Step 3:** `npm test` → fails (module missing).
- [ ] **Step 4:** Implement `types.ts` and `api.ts`. `SUMMARIZE_PROMPT` is upstream's text verbatim: `Summarize this email concisely in 2-4 sentences. Focus on the key points and any action items.` The default unauthorized handler sets `location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search)` guarded by a module flag so it fires once.
- [ ] **Step 5:** `npm test && npm run check` → pass.
- [ ] **Step 6:** Commit `feat(galactica): mailflow-ui API client`.

### Task 3: Stores — mailboxes, messages, selection, toasts

**Files:**
- Create: `src/lib/{session,mailboxes,messages,selection,toasts}.svelte.ts`, `tests/messages.test.ts`, `tests/selection.test.ts`

**Interfaces:**
- Consumes: `api`, types (Task 2).
- Produces:
  - `session`: `{ me: Me | null; aiEnabled: boolean; locked: boolean; load(): Promise<void> }`
  - `mailboxes`: `{ accounts; foldersByAccount: Record<string, Folder[]>; counts: UnreadCounts; current: { accountId?: string; folder: string }; load(); refreshCounts(); open(m: { accountId?: string; folder: string }) }`
  - `groupConversations(messages: Message[]): Conversation[]` where `Conversation = { key: string; ids: string[]; latest: Message; count: number; unread: boolean; starred: boolean }`, keyed by `thread_id ?? id`, ordered by `latest.date` descending.
  - `messages`: `{ conversations: Conversation[]; loading: boolean; query: string; refresh(); loadMore(); search(q: string); clearSearch(); markRead(keys: string[], read: boolean); star(keys, starred); archive(keys); remove(keys); move(keys, folder); snooze(key, until: Date); undo() }`
  - `selection`: `{ selected: Set<string>; opened: string | null; click(key, mods: { shift: boolean; meta: boolean }, order: string[]); open(key); clear() }`
  - `toasts`: `{ items; push(text: string, action?: { label: string; run: () => void }); dismiss(id) }`

- [ ] **Step 1: Failing tests** (`api` mocked with `vi.mock`):
  - `groups a thread across accounts`: the two-account fixture yields one conversation with `count` 3, `ids` of all three, `unread` true if any unread.
  - `archive removes rows first, then keeps them gone`: after `archive([key])` the conversation is absent before the API promise resolves, and `bulkArchive` got every id in the group.
  - `archive rollback`: API rejects → conversation is back in its original position and a toast was pushed.
  - `partial archive`: API resolves `{ archived: [id1], noArchiveFolder: [id2] }` → the conversation remains with the unarchived message, toast mentions it.
  - `undo archive`: `undo()` within the toast moves the archived ids back with `bulkMove(ids, originalFolder)` and restores the rows.
  - `markRead optimistic`: flips `unread` immediately; rejected → flips back.
  - `search replaces the list` and `clearSearch` restores the mailbox list.
- [ ] **Step 2:** `tests/selection.test.ts`: `click` plain selects one; `meta` toggles; `shift` selects the inclusive range in `order` from the last plain-clicked key.
- [ ] **Step 3:** `npm test` → fails.
- [ ] **Step 4:** Implement. Optimistic pattern: snapshot `conversations`, apply, await, on reject restore snapshot + toast; on partial success restore only the not-applied ids. Undo keeps the last archive/delete `{ ids, folder }` for 8 s (delete undoes by moving back from the account's trash folder only if the move endpoint accepts it; otherwise the delete toast has no Undo — decide by reading `bulk-delete` in `mail.js:1629` and note the result in a code comment).
- [ ] **Step 5:** `npm test && npm run check` → pass.
- [ ] **Step 6:** Commit `feat(galactica): mailflow-ui stores with optimistic triage`.

### Task 4: Message body preparation

**Files:**
- Create: `src/lib/body.ts`, `tests/body.test.ts`

**Interfaces:**
- Produces: `prepareBody(body: Body, opts: { remoteImages: boolean; dark: boolean }): string` — a full HTML document for `srcdoc`.

- [ ] **Step 1: Failing tests:**
  - `injects a CSP`: output contains `<meta http-equiv="Content-Security-Policy"` with `script-src 'none'` and, when `remoteImages` is false, `img-src data: cid: /api/` and no `http:`/`https:` sources; with `remoteImages` true, `img-src` adds `https:`.
  - `strips active content`: input with `<script>`, `onload="x"`, `<meta http-equiv="refresh">`, `<iframe>`, `<object>` → none survive (parse output with `DOMParser`, assert counts).
  - `links open outside`: every `<a href>` gets `target="_blank" rel="noopener noreferrer"`.
  - `plain text`: a body with only `text` becomes escaped `<pre>` content with links autolinked; `<b>` in the text appears literally.
  - `base styles`: output includes the system font stack and, when `dark`, `color-scheme: dark`.
- [ ] **Step 2:** `npm test` → fails.
- [ ] **Step 3:** Implement with `DOMParser` (runs in the browser and jsdom); remove the listed elements and every `on*` attribute, then serialize into a document with the CSP meta first in `<head>`.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `feat(galactica): mailflow-ui safe message body rendering`.

### Task 5: Live updates

**Files:**
- Create: `src/lib/live.ts`, `tests/live.test.ts`

**Interfaces:**
- Produces: `startLive(onChange: () => void, opts?: { WebSocketImpl?: typeof WebSocket; now?: () => number }): { connected: () => boolean; stop(): void }`. Connects to `${wss|ws}://${location.host}/ws`. `onChange` is debounced 500 ms and fires for `new_messages`, `folder_updated`, `folder_counts`, `flags_synced`, `sync_complete`, `snooze_wakeup`.

- [ ] **Step 1: Failing tests** with fake timers and a fake WebSocket:
  - `debounces events`: three `new_messages` within 100 ms → one `onChange` after 500 ms; an unknown type → none.
  - `backoff`: successive closes reconnect after 1, 2, 4, 8, 16, 30, 30 s; an `open` resets to 1 s; `connected()` false while closed.
  - `stop` closes and schedules nothing.
- [ ] **Step 2:** `npm test` → fails. **Step 3:** implement. **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `feat(galactica): mailflow-ui live updates over MailFlow's websocket`.

### Task 6: Keymap

**Files:**
- Create: `src/lib/keys.ts`, `tests/keys.test.ts`

**Interfaces:**
- Produces: `type Action = 'next' | 'prev' | 'archive' | 'delete' | 'star' | 'toggleUnread' | 'search' | 'open' | 'back'`; `keyToAction(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null }): Action | null`.

- [ ] **Step 1: Failing tests:** `j`→next, `k`→prev, `e`→archive, `#`→delete, `s`→star, `u`→toggleUnread, `/`→search, `Enter`→open, `Escape`→back; any key with ctrl/meta/alt → null; any key while `target` is an `input`, `textarea` or contenteditable → null except `Escape`.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5:** Commit `feat(galactica): mailflow-ui keyboard map`.

### Task 7: The UI

**Files:**
- Create: all of `src/components/*.svelte`; Modify: `src/App.svelte`
- Test: `tests/app.test.ts`

**Interfaces:**
- Consumes: every store (Task 3), `prepareBody` (4), `startLive` (5), `keyToAction` (6), `streamSummary`, `attachmentUrl` (2).

Behaviour (from the spec, decided here so components agree):
- `App` loads `session`, `mailboxes`, then the unified inbox; starts `startLive(() => { messages.refresh(); mailboxes.refreshCounts(); })`; refreshes on `window` focus; maps `keyToAction` to store calls on `document` keydown; shows `LockedPanel` when `session.locked`.
- Panes: sidebar 220 px, list 360 px, both resizable by dragging the divider (widths in `localStorage` keys `mfui.sidebar`, `mfui.list`). Below 900 px: `mailbox → list → conversation` stack, with a back button, and a right swipe on the conversation going back.
- `MessageRow`: two lines (sender bold when unread + time right-aligned; subject; one-line snippet in `--fg-secondary`), blue dot left when unread, star glyph when starred, count pill-less grey number when `count > 1`, account colour as a 3 px left bar only in the unified inbox.
- `Conversation`: thread via `api.thread(key, { unified: !mailboxes.current.accountId })`, newest last; all but the last two collapsed to one line (sender, snippet, date), click to expand; opening marks the conversation read.
- `MessageBody`: `<iframe sandbox=… srcdoc={prepareBody(...)}>` resized from its `contentDocument.documentElement.scrollHeight` on load and on `ResizeObserver`; "Load images" bar when `hasBlockedRemoteImages`, which refetches with `remoteImages=true`; attachments as chips linking `attachmentUrl`.
- `Toolbar`: archive, delete, star, mark unread, move (folder menu from `mailboxes.foldersByAccount[latest.account_id]`), snooze (later today 18:00, tomorrow 08:00, next week Monday 08:00, local time), Reply and Forward open `https://webmail.arsfeld.one/` in a new tab (`window.open('/', '_blank')`).
- `SummaryCard`: shown only when `session.aiEnabled`; button "Summarize" → streams the concatenated text of the open conversation (each message's `text`, or its HTML's `textContent`) into a card; a second click while streaming aborts.
- `SearchField`: above the list; `Enter` → `messages.search(q)`, `Escape` or clearing → `clearSearch()`.
- `Toasts`: bottom-centre, 8 s, one action button.
- Offline dot: top of the sidebar when `live.connected()` is false.

- [ ] **Step 1: Failing test** `tests/app.test.ts` (jsdom, `api` mocked with fixtures): renders accounts in the sidebar, three conversations in the list, clicking the first opens it and shows its subject in `[data-pane="conversation"]`, pressing `e` removes it from the list.
- [ ] **Step 2:** `npm test` → fails.
- [ ] **Step 3:** Build the components to the behaviour above.
- [ ] **Step 4:** `npm test && npm run check` → pass.
- [ ] **Step 5:** `scripts/shots.mjs`: starts `vite` on a free port with `VITE_MOCK=1`, under which `main.ts` installs a `fetch` stub serving `tests/fixtures/*` (in a module only imported when `import.meta.env.VITE_MOCK`), then Playwright captures 1440×900 light, 1440×900 dark (`colorScheme: 'dark'`), and an iPhone 14 list and conversation, at `deviceScaleFactor: 2`, into `$SCRATCH/mailflow-ui-shots/`. Run `node scripts/shots.mjs` and send the PNGs to the user for review of the look.
- [ ] **Step 6:** Commit `feat(galactica): mailflow-ui three-pane interface`.

### Task 8: Serve at /next/ on galactica

**Files:**
- Create: `modules/hosts/galactica/services/mailflow-ui.nix`
- Modify: `CLAUDE.md` (galactica's host-local module list: add `mailflow-ui`)

**Interfaces:**
- Consumes: `pkgs.mailflow-ui` (Task 1).

- [ ] **Step 1:** The module defines `configurations.nixos.galactica.module` adding to `services.caddy.virtualHosts."webmail.${config.media.config.domain}".extraConfig`:

```caddy
handle_path /next/* {
	root * ${pkgs.mailflow-ui}
	try_files {path} /index.html
	header /assets/* Cache-Control "public, max-age=31536000, immutable"
	header /index.html Cache-Control "no-cache"
	file_server
}
redir /next /next/ 308
```

  with a header comment: why same origin (websocket origin check and OIDC callback are bound to `APP_URL`), and that `handle_path` sorts before the gateway's `reverse_proxy`, so `/next/` never reaches MailFlow.
- [ ] **Step 2:** `nix build .#nixosConfigurations.galactica.config.system.build.toplevel` (alone, niced) → builds.
- [ ] **Step 3:** Validate the generated Caddyfile: `caddy adapt --config <the built etc/caddy/Caddyfile> --adapter caddyfile | jq` and confirm the `webmail.arsfeld.one` route has the `/next/*` subroute before the `reverse_proxy` handler.
- [ ] **Step 4:** Commit `feat(galactica): serve mailflow-ui at webmail.arsfeld.one/next/`, push, `nix develop -c just deploy galactica`.
- [ ] **Step 5:** Verify: `curl -sI https://webmail.arsfeld.one/next/` → 200 `text/html`; `curl -s https://webmail.arsfeld.one/next/` contains `/next/assets/`; `curl -sI https://webmail.arsfeld.one/` still serves MailFlow; `curl -s https://webmail.arsfeld.one/next/some/route` returns the same `index.html`.
- [ ] **Step 6:** Hand the user the URL for the manual pass (inbox loads, open, archive + undo, search, summary, phone width); record anything broken as follow-up tasks rather than calling the PoC done.
