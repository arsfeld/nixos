# MailFlow UI categories and filtering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Category tabs and an Unread-only filter on mailflow-ui's list, and moving conversations between categories (once, or always for a sender or domain).

**Architecture:** Every filter is a query parameter on MailFlow's existing list endpoint, so paging and totals stay server-side. `api.ts` gains the three category endpoints; a pure `categories.ts` holds order, labels, tab visibility and the sender/freemail logic; `MessagesStore` gains filter state and two optimistic move methods; a new `CategoryTabs.svelte` and a Categorize menu in `Toolbar.svelte` are the UI.

**Tech Stack:** Svelte 5 (runes), TypeScript, Vite, vitest, Nix `buildNpmPackage` (tests gate galactica's build).

**Spec:** `docs/superpowers/specs/2026-12-15-mailflow-ui-categories-design.md`

All paths below are relative to `packages/mailflow-ui/` unless they start with `modules/` or `docs/`. Run commands from `packages/mailflow-ui/`. Commit straight to master (no branches).

## Global Constraints

- No change to MailFlow, `modules/hosts/galactica/services/mailflow.nix` or `mailflow-ui.nix`.
- `src/lib/api.ts` stays the only code that knows MailFlow endpoints and response shapes.
- Categories, in tab order: `primary`, `newsletter`, `automated`, `promotion`, `social`; labels `Primary`, `Newsletters`, `Automated`, `Promotions`, `Social`.
- `primary` covers `category` `NULL` or `'primary'` (MailFlow does this in SQL; client code treats a `null` row category as `primary`).
- Freemail domains (no "Always from @domain"): `gmail.com`, `googlemail.com`, `outlook.com`, `hotmail.com`, `live.com`, `yahoo.com`, `icloud.com`, `me.com`, `proton.me`, `protonmail.com`, `fastmail.com`, `gmx.com`.
- Toast copy, exact: conversation move `Moved to <Label>` with action `Undo`; sender move `<Label>: always from <value>, <updated> moved. Edit rules in MailFlow.` with no action (`<value>` is MailFlow's response `value`, the address or `@domain`).
- `npm run check` (svelte-check, `--fail-on-warnings`) and `npm test` must pass at every commit.
- Conventional commits, scope `galactica`, e.g. `feat(galactica): mailflow-ui category tabs`. Never mention Claude.

## Review Focus

1. **Switching tabs or folders while a move is in flight**: a late `refresh()` or rollback must not put rows into the wrong tab. Rollback re-inserts into `rows` only if the store still shows the same mailbox and category it took them from. Test in Task 4.
2. **Unread-only and reading**: opening a conversation with Unread only on marks it read; it must stay in the list until the next refresh (no local filtering by `is_read`). Test in Task 3.
3. **Mixed-sender multi-selection**: the sender/domain choices must not appear; a selection whose latest messages share one address shows them. Test in Task 2.
4. **Stale category counts after switching accounts**: a slow `category-counts` response for the previous account must not overwrite the current one. Test in Task 5.
5. **A message with no sender address**: MailFlow answers 422 to a sender move; the rows come back and the toast shows MailFlow's error. Test in Task 4.

---

### Task 1: API client and types

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/api.ts`
- Create: `tests/fixtures/category-counts.json`, `tests/fixtures/sender-category.json`
- Test: `tests/api.test.ts`

**Interfaces:**
- Produces:
  - `type Category = 'primary' | 'newsletter' | 'promotion' | 'automated' | 'social'` (types.ts)
  - `Message.category: Category | null`
  - `interface CategoryCounts { counts: Partial<Record<Category, number>>; totals: Partial<Record<Category, number>> }`
  - `ListParams` gains `category?: Category; unreadOnly?: boolean`
  - `api.categoryCounts(accountId?: string): Promise<CategoryCounts>` (missing `counts`/`totals` become `{}`)
  - `api.setCategory(id: string, category: Category): Promise<void>` (`PATCH /mail/messages/:id/category` `{category}`)
  - `api.senderCategory(messageId: string, scope: 'sender' | 'domain', category: Category): Promise<{ value: string; updated: number }>` (`POST /rules/sender-category`)

- [ ] **Step 1: Record fixtures** from MailFlow's routes (`backend/src/routes/mail.js` `/category-counts`, `backend/src/routes/rules.js` `/sender-category`):
  - `category-counts.json`: `{"counts":{"primary":12573,"newsletter":23758,"automated":7399,"promotion":51},"totals":{"primary":36203,"newsletter":39492,"automated":18383,"promotion":198}}`
  - `sender-category.json`: `{"ok":true,"ruleId":"bbbbbbbb-0000-4000-8000-000000000001","created":true,"scope":"domain","value":"@news.example","category":"newsletter","updated":312}`

- [ ] **Step 2: Write failing tests** in `tests/api.test.ts`, `describe('categories')`:
  - `list sends category and unreadOnly`: `api.messages({ category: 'newsletter', unreadOnly: true })` → params `{ folder: 'INBOX', limit: '50', offset: '0', category: 'newsletter', unreadOnly: 'true' }`; `api.messages({ unreadOnly: false })` has no `unreadOnly` param.
  - `category counts, scoped and parsed`: `api.categoryCounts('acc-1')` hits `/api/mail/category-counts` with `{ accountId: 'acc-1' }` and returns the fixture; `api.categoryCounts()` sends no params; a `{counts:{}}` response yields `{ counts: {}, totals: {} }`.
  - `setCategory patches one message`: method `PATCH`, url `/api/mail/messages/<id>/category`, body `{"category":"automated"}`.
  - `senderCategory posts and returns value and updated`: method `POST`, url `/api/rules/sender-category`, body `{ messageId, scope: 'domain', category: 'newsletter' }`; returns `{ value: '@news.example', updated: 312 }`.

- [ ] **Step 3: Run** `npx vitest run tests/api.test.ts`. Expected: the four new tests FAIL.

- [ ] **Step 4: Implement** the types and the three calls in `api.ts`. `qs()` already drops `false`, so `unreadOnly` passes through as is.

- [ ] **Step 5: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 6: Commit** `feat(galactica): mailflow-ui category API client`.

### Task 2: Category logic (`categories.ts`)

**Files:**
- Create: `src/lib/categories.ts`, `tests/categories.test.ts`

**Interfaces:**
- Consumes: `Category`, `CategoryCounts` (Task 1); type `Conversation` from `messages.svelte.ts` (type-only import).
- Produces:
  - `CATEGORIES: readonly Category[]` (tab order)
  - `categoryLabel(c: Category): string`
  - `visibleTabs(totals: CategoryCounts['totals']): Category[]` — in `CATEGORIES` order, those with `totals[c] > 0`, plus `primary` always
  - `FREEMAIL: ReadonlySet<string>`
  - `senderChoices(convs: Conversation[]): { messageId: string; address: string; domain: string | null } | null` — `null` when `convs` is empty, any latest message has no `from_email` containing `@`, or the latest messages' addresses differ (compared trimmed, lower-cased); `messageId` is the first conversation's `latest.id`; `domain` is `'@' + part after the last @`, or `null` when that part is in `FREEMAIL`

- [ ] **Step 1: Write failing tests** in `tests/categories.test.ts` (build conversations with `groupConversations` from fixture rows, editing `from_email`):
  - `tabs follow totals and keep primary`: `visibleTabs({ newsletter: 3, promotion: 0 })` → `['primary', 'newsletter']`; `visibleTabs({})` → `['primary']`; the fixture totals → `['primary','newsletter','automated','promotion']`.
  - `labels`: `CATEGORIES.map(categoryLabel)` → `['Primary','Newsletters','Automated','Promotions','Social']`.
  - `one sender gives address and domain`: from `Deals@News.Example` → `{ address: 'deals@news.example', domain: '@news.example', messageId: <latest id> }`.
  - `freemail hides the domain`: `someone@gmail.com` → `domain: null`; `x@proton.me` → `domain: null`.
  - `mixed senders give nothing`: two conversations from different addresses → `null`; two from the same address → non-null.
  - `no address gives nothing`: `from_email: null` and `from_email: 'undisclosed'` → `null`.

- [ ] **Step 2: Run** `npx vitest run tests/categories.test.ts`. Expected: FAIL (module missing).

- [ ] **Step 3: Implement** `src/lib/categories.ts` with the constants from Global Constraints.

- [ ] **Step 4: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui category order, tabs and sender choices`.

### Task 3: List filters in `MessagesStore`

**Files:**
- Modify: `src/lib/messages.svelte.ts`
- Test: `tests/messages.test.ts`

**Interfaces:**
- Consumes: `ListParams.category`, `ListParams.unreadOnly`, `Category` (Task 1).
- Produces on `MessagesStore`:
  - `mailbox: { accountId?: string; folder: string; category?: Category }` (category set only for an Inbox)
  - `unreadOnly = $state(false)`
  - `inbox: boolean` — `$derived`: no `query` and `mailbox.folder.toUpperCase() === 'INBOX'`
  - `open(mailbox: { accountId?: string; folder: string })` now sets `category: 'primary'` for an Inbox and leaves it unset elsewhere; keeps `unreadOnly`
  - `showCategory(c: Category): Promise<void>` — sets `mailbox.category`, clears `rows`, refreshes
  - `setUnreadOnly(on: boolean): Promise<void>` — sets it, clears `rows`, refreshes
  - `refresh()` and `loadMore()` send `{ ...mailbox, unreadOnly }`; `search()` sends neither

- [ ] **Step 1: Write failing tests** in `tests/messages.test.ts`, `describe('filters')`:
  - `an Inbox opens on Primary`: after `open({ folder: 'INBOX' })`, `api.messages` was called with `category: 'primary'`; after `open({ accountId: 'a', folder: 'Archive' })`, no `category` key.
  - `showCategory reloads that category`: `await store.showCategory('newsletter')` → last call has `category: 'newsletter'`, `offset` absent or 0.
  - `unread only sticks across folders and tabs`: `await store.setUnreadOnly(true)`, then `open` another folder and `showCategory` → every later call has `unreadOnly: true`; `loadMore()` too.
  - `search ignores the filters`: with unreadOnly on and category set, `store.search('x')` calls `api.search('x', undefined)` and `inbox` is `false`.
  - `a read conversation stays while unread only is on` (Review Focus 2): unreadOnly on, `await store.markRead(['t-cabin'], true)` (with `bulkRead` resolved) → `t-cabin` still in `conversations`.

- [ ] **Step 2: Run** `npx vitest run tests/messages.test.ts`. Expected: new tests FAIL.

- [ ] **Step 3: Implement** the state and methods above.

- [ ] **Step 4: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui category and unread filters in the list store`.

### Task 4: Moving conversations between categories

**Files:**
- Modify: `src/lib/messages.svelte.ts`
- Test: `tests/messages.test.ts` (add `setCategory`, `senderCategory` to the `vi.mock` api object)

**Interfaces:**
- Consumes: `api.setCategory`, `api.senderCategory` (Task 1); `categoryLabel` (Task 2).
- Produces on `MessagesStore`:
  - `onCountsChanged: () => void` — public field, default no-op; called after every successful move, Undo, and sender move
  - `recategorize(keys: string[], category: Category): Promise<void>`
  - `recategorizeSender(key: string, messageId: string, scope: 'sender' | 'domain', category: Category): Promise<void>`

Behaviour to implement:
- `recategorize`: take the conversations' rows (existing `take`), remember each row's previous `category`, `Promise.allSettled` a `setCategory` per row. Rows whose call failed are restored (with their old category) and MailFlow's first error is toasted. If any succeeded: toast `Moved to <Label>` with `Undo`. Undo: restore the succeeded rows (old categories) and `setCategory(id, previous ?? 'primary')` each; a failure toasts the error. Call `onCountsChanged()` after the move and after Undo.
- `recategorizeSender`: take the conversation's rows; call `senderCategory`; on success toast the exact sender copy, then `refresh()` and `onCountsChanged()`; on error restore and toast MailFlow's error.
- Restoring (both methods, and Undo) only re-inserts rows if `mailbox` (account, folder, category) and `query` are what they were when the rows were taken (Review Focus 1); otherwise it drops them, since they belong to another view.

- [ ] **Step 1: Write failing tests**, `describe('recategorize')`:
  - `moves out, patches every message, offers undo`: `recategorize(['t-cabin'], 'newsletter')` → `t-cabin` gone; `setCategory` called for `…0001` and `…0002` with `'newsletter'`; toast text `Moved to Newsletters` with action label `Undo`; `onCountsChanged` called once.
  - `undo puts messages back in their own category`: give `…0001` category `null` and `…0002` `'automated'`; run the toast's action → `t-cabin` back; `setCategory` called with (`…0001`, `'primary'`) and (`…0002`, `'automated'`).
  - `a refused message comes back`: `setCategory` rejects for `…0002` with `ApiError('Nope', 400)` → that row is back in `rows`, a toast reads `Nope`.
  - `switching tabs before a refusal drops the rows` (Review Focus 1): `setCategory` pending; `await store.showCategory('automated')` (mock returns `[]`); reject → `rows` stays empty.
- `describe('recategorizeSender')`:
  - `saves the rule, reports and refreshes`: `senderCategory` resolves `{ value: '@news.example', updated: 312 }` → called with (`<latest id>`, `'domain'`, `'newsletter'`); toast text exactly `Newsletters: always from @news.example, 312 moved. Edit rules in MailFlow.` with no action; `api.messages` called again; `onCountsChanged` called.
  - `a sender MailFlow cannot match comes back` (Review Focus 5): rejects `ApiError('This message has no sender address to match', 422)` → conversation back, toast with that text, no refresh.

- [ ] **Step 2: Run** `npx vitest run tests/messages.test.ts`. Expected: new tests FAIL.

- [ ] **Step 3: Implement** the two methods and `onCountsChanged`.

- [ ] **Step 4: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui move conversations between categories`.

### Task 5: Category counts in `mailboxes`

**Files:**
- Modify: `src/lib/mailboxes.svelte.ts`, `src/App.svelte`, `src/components/Sidebar.svelte`
- Test: `tests/mailboxes.test.ts` (add `categoryCounts` to its api mock)

**Interfaces:**
- Consumes: `api.categoryCounts`, `CategoryCounts` (Task 1); `messages.onCountsChanged` (Task 4).
- Produces on `mailboxes`:
  - `categoryCounts = $state<CategoryCounts>({ counts: {}, totals: {} })`
  - `refreshCounts(accountId?: string): Promise<void>` — fetches unread counts and category counts for `accountId` in parallel; a category response is applied only if `accountId` is still the latest one asked for (Review Focus 4); a failure keeps the previous value
- Wiring: `App.svelte`'s `refresh` and the startup call pass `messages.mailbox.accountId`; it sets `messages.onCountsChanged = () => void mailboxes.refreshCounts(messages.mailbox.accountId)`. `Sidebar.open()` calls `mailboxes.refreshCounts(accountId)` when it opens an Inbox.

- [ ] **Step 1: Write failing tests**:
  - `category counts follow the account`: `refreshCounts('acc-1')` → `categoryCounts` equals the fixture, `api.categoryCounts` called with `'acc-1'`.
  - `a stale account's counts are ignored`: first call's promise resolves after a second call for `'acc-2'` → `categoryCounts` holds `'acc-2'`'s result.
  - `a failure keeps the old counts`.

- [ ] **Step 2: Run** `npx vitest run tests/mailboxes.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** and wire `App.svelte` and `Sidebar.svelte`.

- [ ] **Step 4: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui category counts`.

### Task 6: Tabs, Unread toggle, Categorize menu, `c` key, mock

**Files:**
- Create: `src/components/CategoryTabs.svelte`
- Modify: `src/components/MessageList.svelte`, `src/components/Toolbar.svelte`, `src/lib/actions.ts`, `src/lib/keys.ts`, `src/lib/ui.svelte.ts`, `src/App.svelte`, `src/mock.ts`
- Test: `tests/keys.test.ts`, `tests/app.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `Action` gains `'categorize'`, key `c`
  - `ui.categorizeMenu = $state(0)` — a counter the `c` key bumps; `Toolbar` opens its Categorize menu when it changes
  - `actions.categorize(category: Category, scope: 'conversation' | 'sender' | 'domain')` — through `removeAndAdvance` with `targetKeys()`; `'conversation'` → `messages.recategorize(keys, category)`; otherwise `messages.recategorizeSender(keys[0], choice.messageId, scope, category)` with `choice = senderChoices(convs(keys))`

UI decisions:
- `CategoryTabs.svelte` sits between `SearchField` and `.rows` in `MessageList`. When `messages.inbox`: a segmented control of `visibleTabs(mailboxes.categoryCounts.totals)`, each `<Label>` plus `counts[c]` in grey when non-zero, current = `messages.mailbox.category`; a click clears the selection, sets `ui.view = 'list'`, calls `showCategory`. When not searching: an `Unread only` toggle button (`aria-pressed`). Nothing renders during a search. It wraps to two lines on narrow screens; it uses the existing tokens (`--bg-hover`, `--bg-selected`, `--fg-secondary`, `--separator`).
- `MessageList`'s subtitle when unreadOnly is on and the list is empty: `No unread messages`.
- Toolbar: a Categorize button (icon `tray`, title `Categorize (c)`) shown only when `messages.inbox`. Its menu has one section per category other than the current tab: a heading `<Label>`, then `This conversation` (or `<n> conversations`), then `Always from <address>` and `Always from <domain>` when `senderChoices` gives them.
- `mock.ts`: give fixture/extra rows a mix of categories (at least one `newsletter` and one `automated`, none `social`); `/mail/messages` honours `category` (null as primary) and `unreadOnly`; add `/mail/category-counts`, `PATCH …/category` (updates the row), `/rules/sender-category` (re-categorizes rows by address or domain and returns `{ value, updated }`).

- [ ] **Step 1: Write failing tests**:
  - keys: add `c: 'categorize'` to `maps the documented keys`.
  - app (`tests/app.test.ts`, same harness as its existing tests): `inbox shows category tabs with counts` (with `category-counts.json` served, tabs `Primary`, `Newsletters`, `Automated`, `Promotions`, no `Social`); `clicking a tab reloads that category`; `unread only toggles the list request`; `no tabs in another folder or during a search`.

- [ ] **Step 2: Run** `npm test`. Expected: new tests FAIL.

- [ ] **Step 3: Implement** the component, toolbar menu, action, key, `ui` counter, `App` keydown case, and mock routes.

- [ ] **Step 4: Run** `npm run check && npm test`. Expected: all pass.

- [ ] **Step 5: Screenshots.** `node scripts/shots.mjs <scratch dir>` (environment as its header comment says). Expected: desktop and phone shots show the tabs, the Unread toggle and an open Categorize menu; no overflow at phone width. Add a step to `scripts/shots.mjs` that opens the Categorize menu if it does not already capture one.

- [ ] **Step 6: Commit** `feat(galactica): mailflow-ui category tabs and Categorize menu`.

### Task 7: Build, deploy, check on the real site

**Files:** none (a fix found here goes back into the owning task's files).

- [ ] **Step 1: Build galactica.** From the repo root: `nix build .#nixosConfigurations.galactica.config.system.build.toplevel`. Expected: succeeds (the package's `checkPhase` runs `npm run check` and `npm test`). If the `npmDepsHash` is unchanged no dependency was added; one was not needed.
- [ ] **Step 2: Push and deploy.** `git push`, then `nix develop -c just deploy galactica`.
- [ ] **Step 3: Manual pass** on `https://webmail.arsfeld.one/next/`: the tabs show the counts MailFlow's own tabs show; Newsletters lists newsletters; Unread only reduces the list and survives a folder switch; move one conversation to Automated and Undo it; "Always from @<a newsletter domain>" moves that sender's mail and the rule appears in MailFlow's rules list; a gmail.com sender offers no domain choice.
- [ ] **Step 4: Update `CLAUDE.md`**'s mailflow-ui line under host-local modules if anything learned is not obvious from the code; commit `docs(galactica): …` only if there is something.
