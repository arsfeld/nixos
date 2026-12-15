# MailFlow UI compose Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New message, reply, reply all and forward inside `webmail.arsfeld.one/next/`, with IMAP drafts, attachments, contact autocomplete and undoable send.

**Architecture:** Pure builders in `src/lib/compose.ts` turn MailFlow messages into a `Draft` and a `Draft` into request bodies. A runes store (`src/lib/composer.svelte.ts`) owns open composers, autosave and the send/undo/poll cycle. Svelte components render it inline (replies) or docked (new messages), and as a full-screen sheet below 900 px. Tiptap is lazy-loaded behind `src/lib/editor.ts`.

**Tech Stack:** Svelte 5 runes, TypeScript, Vite 8, vitest + jsdom, Tiptap 3 (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/pm`), `buildNpmPackage`.

**Spec:** `docs/superpowers/specs/2026-12-15-mailflow-ui-compose-design.md` (read it first; this plan argues from it). Upstream source for checking shapes: `git clone --depth 1 https://github.com/maathimself/mailflow` into the scratchpad.

## Global Constraints

- All work is in `packages/mailflow-ui/`; run npm commands there. Commit straight to `master`, conventional commits with scope `galactica` (e.g. `feat(galactica): mailflow-ui …`). No branches, no worktrees.
- `npm run check` (svelte-check, `--fail-on-warnings`) and `npm test` must pass at every commit; `package.nix`'s `npmDepsHash` must match `package-lock.json` at every commit.
- `src/lib/api.ts` is the only file that knows MailFlow endpoints and response shapes.
- Addresses from MailFlow are `{name, email}`. Recipients go to MailFlow as strings: `Name <email>` or `email`.
- Undo window: `undoSeconds: 10`. Autosave: 2000 ms after the last edit. Contact search: from 2 chars, 150 ms debounce. Poll after the undo window: 1 s, doubling, capped at 10 s, giving up 120 s after the window.
- Attachment limits (the draft's, since every attachment is saved in drafts): **5 files, 15 MB** (`15 * 1024 * 1024` bytes, counted on decoded size).
- Send attachments: `{filename, content, contentType}`. Draft attachments: `{filename, contentBase64, contentType}`.
- Keys: `c` new, `r` reply, `a` reply all, `f` forward; in a composer `Cmd/Ctrl+Enter` sends and `Esc` closes.
- Narrow breakpoint stays `max-width: 899px`.
- Tiptap must not be in the entry chunk: only a dynamic `import()` reaches it.
- Copy strings fixed by this plan (use verbatim): `Saving…`, `Saved`, `Not saved · Retry`, `Sending… {n}s` with action `Undo`, `Draft discarded` with action `Undo`, `Couldn't confirm the message was sent. Check Sent.`, `Too late to undo — the message is already sending.`, `Add a recipient.`, `Fix the address "{x}".`, `Send without a subject?`, `Sign in to MailFlow to keep going — your message is safe here.`, `MailFlow is locked — unlock it to keep going.`, `Attachments are limited to 5 files and 15 MB.`, `Remove or retry the attachment that failed.`

## Review Focus

1. **Replying to your own message** (a copy in Sent, or `from_email` is one of your addresses): To must be the original's external recipients, never yourself. Test in Task 2.
2. **Display names with commas or quotes** (`"Doe, Jane" <jane@x.com>`): formatting then parsing must give one recipient, not two. Test in Task 2.
3. **An edit while an autosave is in flight:** the edit is saved by a follow-up save that replaces the copy the first save created (its new `uid`), leaving exactly one draft. Test in Task 3.
4. **Undo pressed after the server has started sending** (`cancel` answers `{cancelled:false, status:'sending'|'sent'}`): do not reopen the composer as if undone; show `Too late to undo — the message is already sending.` and keep polling. Test in Task 3.
5. **Closing a composer whose carried-over attachment failed to fetch:** must not silently drop it; close is refused with `Remove or retry the attachment that failed.` Test in Task 3.

---

### Task 1: Correct the address shape and add the compose endpoints to the API client

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/api.ts`, `src/components/MessageView.svelte` (uses `a.address`), `src/mock.ts`, `tests/fixtures/messages-unified.json`, `tests/fixtures/thread.json`, `tests/fixtures/search.json` (any `"address":` key inside an address object → `"email":`)
- Create fixtures: `tests/fixtures/message-detail.json`, `aliases.json`, `contacts.json`, `send-held.json`, `send-status-sent.json`, `draft-saved.json`, `reply-draft-none.json`, `reply-draft-open.json`
- Test: `tests/api.test.ts`

**Interfaces:**
- Produces (types.ts):
  - `Address { name?: string | null; email: string }` (replaces `address`)
  - `Account` gains `sender_name: string | null; signature: string | null; signature_enabled: boolean`
  - `MessageDetail extends Message { uid: number; cc_addresses: Address[] | null; reply_to: Address[] | null; in_reply_to: string | null; thread_references: string | null; delivery_addresses: string[] | null }`
  - `Alias { id: string; account_id: string; name: string | null; email: string; reply_to: string | null; signature: string | null }`
  - `Contact { name: string | null; email: string }`
  - `SavedRef { uid: number; folder: string; accountId: string }`
  - `SendStatus { status: 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled' | 'lost' | 'unknown'; error?: string }`
  - `HeldSend { pendingId: string; sendAt: string; remainingMs: number }`
  - `SendRequest` and `DraftRequest`: the bodies of `POST /mail/send` and `POST /mail/draft` exactly as the spec's "Backend contract" lists them (fields optional where MailFlow treats them as optional).
- Produces (api.ts), all composer calls with `authRedirect: false`:
  - `api.message(id): Promise<MessageDetail>` — `GET /mail/messages/:id`
  - `api.messageBcc(id): Promise<Address[]>` — `GET /mail/messages/:id/bcc` → `.bcc`
  - `api.aliases(accountId): Promise<Alias[]>`
  - `api.contacts(q): Promise<Contact[]>` — `GET /search/contacts?q=` → `.contacts`
  - `api.send(req: SendRequest, idempotencyKey: string): Promise<HeldSend | { sent: true }>` — 202 → `HeldSend`; 200 → `{ sent: true }`; header `X-Idempotency-Key`
  - `api.sendStatus(id): Promise<SendStatus>`, `api.cancelSend(id): Promise<{ cancelled: boolean } & Partial<SendStatus>>`
  - `api.saveDraft(req: DraftRequest): Promise<SavedRef>` — maps response `{uid, folder}` plus `req.accountId`
  - `api.deleteDraft(ref: SavedRef): Promise<void>` — `DELETE /mail/draft/:uid?accountId&folder`
  - `api.replyDraft(messageId): Promise<{ draft: MessageDetail; body: Body } | null>` — `GET /mail/messages/:id/reply-draft?open=true`; `{draft:null}` → `null`
  - `api.attachmentBase64(messageId, part): Promise<string>` — fetches `attachmentUrl`, returns base64 without the `data:` prefix
- `request()` gains a 4th parameter `opts: { authRedirect?: boolean; headers?: Record<string,string> } = {}`; with `authRedirect: false` a 401/423 throws `ApiError` without calling the handlers.

- [ ] **Step 1: Record fixtures.** Shapes come from upstream `backend/src/routes/{mail,send,draft,search,accounts}.js` (spec "Backend contract"). `message-detail.json` is the first row of `thread.json` plus `uid: 412`, `cc_addresses: [{"name":"Noah","email":"noah@example.com"}]`, `reply_to: null`, `in_reply_to: "<a1@example.com>"`, `thread_references: "<a0@example.com> <a1@example.com>"`, `delivery_addresses: ["alex@example.com"]`. `send-held.json` is `{"ok":true,"pending":true,"pendingId":"9b2d…(a uuid)","sendAt":"2026-12-15T12:00:10.000Z","remainingMs":9800}`. `draft-saved.json` is `{"uid":77,"folder":"Drafts"}`. `reply-draft-open.json` is `{"draft": <a MessageDetail in folder "Drafts" with uid 78>, "body": <body.json with one attachment>}`.

- [ ] **Step 2: Write failing tests** in `tests/api.test.ts`, `describe('compose endpoints')`:
  - `send posts the body with the idempotency key and maps 202 to a held send`: asserts method POST, path `/api/mail/send`, header `X-Idempotency-Key: k1`, body round-trips, result equals `{pendingId, sendAt, remainingMs: 9800}`.
  - `send maps 200 to sent`.
  - `saveDraft returns a SavedRef carrying the account`: result `{uid: 77, folder: 'Drafts', accountId: req.accountId}`.
  - `deleteDraft puts account and folder in the query`: path `/api/mail/draft/77`, params `{accountId, folder: 'Drafts'}`, method DELETE.
  - `replyDraft maps {draft:null} to null` and `opens an existing reply draft` (query `open=true`).
  - `contacts and messageBcc unwrap their lists`.
  - `composer calls do not redirect on 401 or 423`: with spy handlers, `api.saveDraft` against 401 rejects with `ApiError` status 401 and neither handler is called; `api.accounts()` against 401 still calls `unauthorized` once.
  - `attachmentBase64 strips the data URL prefix`: response bytes `hi` → `'aGk='`.

- [ ] **Step 3: Run** `npx vitest run tests/api.test.ts` → the new tests FAIL (`api.send is not a function`, …).

- [ ] **Step 4: Implement** the types and endpoints above. Rename `Address.address` → `email` and fix every reader (`npm run check` lists them), the fixtures and `mock.ts`.

- [ ] **Step 5: Run** `npm run check && npm test` → all PASS.

- [ ] **Step 6: Commit** `fix(galactica): mailflow-ui address shape is {name, email}; compose endpoints in api.ts`.

---

### Task 2: Pure compose builders

**Files:**
- Create: `src/lib/compose.ts`
- Test: `tests/compose.test.ts`

**Interfaces:**
- Consumes: types from Task 1.
- Produces:
  ```ts
  export type Kind = 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
  export interface Attach { key: string; filename: string; contentType: string; size: number;
    state: 'loading' | 'ready' | 'failed'; base64?: string; source?: { messageId: string; part: string } }
  export interface Draft { kind: Kind; accountId: string; aliasId: string | null;
    to: string[]; cc: string[]; bcc: string[]; subject: string;
    html: string; quoteHtml: string | null; signatureOn: boolean;
    merged: boolean;            // a reopened draft: signature and quote are already inside html
    inReplyTo: string | null; references: string | null; attachments: Attach[] }
  export interface Identity { account: Account; aliases: Alias[] }
  export const MAX_FILES = 5, MAX_BYTES = 15 * 1024 * 1024;
  export function formatAddress(a: Address): string
  export function parseAddressInput(text: string): string[]
  export function emailOf(recipient: string): string            // lowercased bare address
  export function isValidAddress(recipient: string): boolean
  export function prefixSubject(prefix: 'Re' | 'Fwd', subject: string | null): string
  export function replyRecipients(m: MessageDetail, owned: Set<string>, all: boolean): { to: string[]; cc: string[] }
  export function ownedAddresses(id: Identity): Set<string>
  export function pickAlias(m: MessageDetail, aliases: Alias[]): string | null
  export function referencesOf(m: MessageDetail): string | null
  export function buildQuote(kind: 'reply' | 'replyAll' | 'forward', m: MessageDetail, body: Body): string
  export function signatureFor(id: Identity, aliasId: string | null): string | null
  export function fromMessage(kind: 'reply' | 'replyAll' | 'forward', m: MessageDetail, body: Body, id: Identity): Draft
  export function newDraft(accountId: string): Draft
  export function fromSavedDraft(m: MessageDetail, body: Body, bcc: Address[]): Draft
  export function unproxyImages(html: string): string
  export function isEmpty(d: Draft): boolean
  export function sendBlocker(d: Draft): string | null
  export function attachBlocker(current: Attach[], adding: { size: number }[]): string | null
  export function toSendRequest(d: Draft, saved: SavedRef | null): SendRequest
  export function toDraftRequest(d: Draft, saved: SavedRef | null): DraftRequest
  ```
  `fromMessage`/`fromSavedDraft` put attachments to carry over in `attachments` with `state: 'loading'` and a `source`; Task 3 fetches them.

- [ ] **Step 1: Write failing tests** in `tests/compose.test.ts` (use `message-detail.json`, `accounts.json`, `aliases.json`, `body.json`; own address `alex@example.com`):
  - `formatAddress`: `{name:'Priya Shah', email:'priya@x.com'}` → `Priya Shah <priya@x.com>`; no name → `priya@x.com`; `{name:'Doe, Jane', email:'j@x.com'}` → `"Doe, Jane" <j@x.com>`; a name with `"` gets `\"`; CR/LF in a name become spaces.
  - **Review Focus 2** `parseAddressInput round-trips names with commas`: `parseAddressInput(formatAddress({name:'Doe, Jane', email:'j@x.com'}) + ', b@x.com; c@x.com\nd@x.com')` → `['"Doe, Jane" <j@x.com>', 'b@x.com', 'c@x.com', 'd@x.com']`; empty pieces dropped.
  - `isValidAddress`: true for `a@b.co`, `Name <a@b.co>`; false for `a@b`, `@b.co`, `a b@c.co`, `Name <>`.
  - `prefixSubject`: `('Re','Hello')` → `Re: Hello`; `('Re','RE: Hello')` → `RE: Hello`; `('Fwd','Fw: x')` → `Fw: x`; `('Re', null)` → `Re: `.
  - `replyRecipients` reply: sender → To, Cc empty; with `reply_to: [{email:'list@x.com'}]` → To `list@x.com`.
  - `replyRecipients` reply all: To = sender, Cc = original To + Cc minus `alex@example.com` and minus the sender, deduplicated case-insensitively.
  - **Review Focus 1** `replying to your own message goes to its recipients`: `from_email: 'alex@example.com'`, `to_addresses: [{email:'bob@x.com'}]` → To `['bob@x.com']`, never contains `alex@example.com`; same for an alias's address in `from_email`.
  - `pickAlias`: alias whose email appears in `delivery_addresses` wins, then To, then Cc; none → `null`.
  - `referencesOf`: `thread_references` plus `message_id`, deduplicated, space-joined; with no references → `in_reply_to + message_id`; none → `null`.
  - `buildQuote` reply: starts with `On ` and contains ` wrote:`, the body inside `<blockquote type="cite">`; a sender name `<img src=x>` appears escaped (`&lt;img`). Text-only body is escaped and newline-to-`<br>`. Forward: contains `Forwarded message`, `From:`, `Date:`, `Subject:`, `To:` and the body not inside a blockquote.
  - `fromMessage('forward', …)`: subject `Fwd: …`, To empty, one `Attach` per `body.attachments` with `state:'loading'` and `source:{messageId, part}`; `fromMessage('reply', …)` has no attachments, `inReplyTo` = `message_id`, `signatureOn` = account's `signature_enabled`.
  - `signatureFor`: alias signature when the alias has one, else the account's; `null` when `signature_enabled` is false.
  - `unproxyImages` (cases from upstream `frontend/src/utils/imageProxy.test.js`): `/api/mail/messages/<uuid>/image?u=https%3A%2F%2Fcdn.x.com%2Fa.png` → `https://cdn.x.com/a.png`; same with `https://webmail.arsfeld.one` in front; with `&w=600` and `&amp;w=600` suffixes; a malformed `%E0%A4%A` encoding is left unchanged.
  - `isEmpty`: a `newDraft` is empty; any recipient, subject, body text (not just `<p></p>`) or attachment makes it non-empty.
  - `sendBlocker`: no recipients → `Add a recipient.`; `bad@` in Cc → `Fix the address "bad@".`; valid → `null`.
  - `attachBlocker`: a 6th file or a total over 15 MB → `Attachments are limited to 5 files and 15 MB.`
  - `toSendRequest` fresh reply with signature on: `bodyIsHtml: true`, `quotedBodyHtml` set and un-proxied, no `editedSignature` key, `aliasId` present only when set, attachments as `{filename, content, contentType}`, `draft` = the SavedRef when given, `undoSeconds: 10`.
  - `toSendRequest` with signature off: `editedSignature: null`. Merged draft: `editedSignature: null` and no `quotedBodyHtml`. `body` is un-proxied too.
  - `toDraftRequest`: attachments as `{filename, contentBase64, contentType}`; `existingUid/existingFolder/existingAccountId` from the SavedRef; same signature/quote rule.

- [ ] **Step 2: Run** `npx vitest run tests/compose.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement** `src/lib/compose.ts`. Notes where the tests leave a choice:
  - `replyRecipients` follows upstream `resolveReplyRecipients` (`frontend/src/utils/composeFromMessage.js`) minus its Sent-folder check: own message → external To, else external Cc, else original To; otherwise `reply_to[0]` or the sender.
  - Escape every message-derived string in quote headers (`&<>"'`), as upstream's `escapeHtml`.
  - Quote and signature HTML are not run through `body.ts`'s `clean()` here; the components show them in a sandboxed iframe (Task 7) and Tiptap's schema cleans them on edit (Task 5).

- [ ] **Step 4: Run** `npx vitest run tests/compose.test.ts && npm run check` → PASS.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui compose builders`.

---

### Task 3: Composer store: open, autosave, discard, send, undo, poll

**Files:**
- Create: `src/lib/composer.svelte.ts`
- Modify: `src/lib/toasts.svelte.ts` (add `update(id: number, text: string): void`)
- Test: `tests/composer.test.ts`

**Interfaces:**
- Consumes: Task 1 `api.*`, Task 2 builders.
- Produces:
  ```ts
  export type Place = 'inline' | 'floating';
  export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
  export class Composer { readonly id: number; place: Place; convKey: string | null;
    draft: Draft; saved: SavedRef | null; save: SaveState; minimized: boolean;
    error: string | null; auth: null | 'signin' | 'locked'; }   // fields are $state
  class Composers {
    list: Composer[];                                            // $state
    inlineFor(convKey: string): Composer | undefined;
    open(draft: Draft, o: { place: Place; convKey?: string; saved?: SavedRef | null; error?: string }): Composer;
    edit(c: Composer, patch: Partial<Draft>): void;               // schedules autosave
    saveNow(c: Composer): Promise<void>;
    addFiles(c: Composer, files: File[]): Promise<string | null>; // blocker text or null
    retryAttachment(c: Composer, key: string): Promise<void>;
    removeAttachment(c: Composer, key: string): void;
    close(c: Composer): Promise<string | null>;                   // blocker text, or null when closed
    discard(c: Composer): Promise<void>;
    send(c: Composer, opts?: { confirmEmptySubject?: () => boolean }): Promise<string | null>;
    hasUnsaved(): boolean;
  }
  export const composers: Composers;
  export function startNew(accountId?: string): Promise<Composer>;
  export function startReply(kind: 'reply' | 'replyAll' | 'forward', messageId: string, convKey: string): Promise<Composer>;
  export function openSavedDraft(messageId: string): Promise<Composer>;
  ```
- Behaviour fixed here (from the spec): at most one inline composer per `convKey` (`open` returns the existing one); `startReply` for `reply`/`replyAll` calls `api.replyDraft` first and opens `fromSavedDraft` (`kind: 'draft'`, saved = its ref) when one exists; carried-over attachments are fetched with `api.attachmentBase64` after `open`; `startNew` without an account uses the first account in `mailboxes`; a draft's identity (account + aliases) is loaded with `api.accounts`/`api.aliases` and cached per account.

- [ ] **Step 1: Write failing tests** in `tests/composer.test.ts` with `vi.useFakeTimers()` and `vi.mock('../src/lib/api')` (pattern of `tests/app.test.ts`):
  - `autosaves 2 s after the last edit and replaces the previous copy`: two edits 1 s apart → one `saveDraft` at 3 s; a later edit → second `saveDraft` with `existingUid: 77`; `c.save` goes `saving` → `saved`.
  - `does not save an empty draft` and `does not save while an attachment is loading or failed`.
  - **Review Focus 3** `an edit during a save is saved after it, replacing the new copy`: first `saveDraft` is a deferred promise resolving `{uid: 80}`; edit while pending; resolve; advance 2 s → exactly one more `saveDraft` with `existingUid: 80`; never two concurrent calls.
  - `a failed save keeps the draft and sets error state`: `saveDraft` rejects 500 → `c.save === 'error'`, draft unchanged, no toast pushed.
  - `401 and 423 set the auth banner instead of navigating`: `c.auth` becomes `'signin'` / `'locked'`.
  - `discard deletes the saved copy and Undo reopens and saves it`: `deleteDraft(savedRef)`; toast `Draft discarded`; running its action re-adds the composer and calls `saveDraft` without `existingUid`.
  - `send refuses blockers`: no recipient → returns `Add a recipient.`, no API call; empty subject with `confirmEmptySubject: () => false` → no call.
  - `send holds, counts down, and Undo restores`: `api.send` → held (`remainingMs: 9800`); composer removed; toast text `Sending… 10s` then `Sending… 9s` after 1 s; Undo → `cancelSend` returns `{cancelled:true}` → composer back with the same draft and saved ref; a second send uses a new idempotency key.
  - `a retried send reuses its idempotency key`: `api.send` rejects with a network `TypeError` once, then `send(c)` again → same key both times.
  - **Review Focus 4** `undo after sending started is refused`: `cancelSend` → `{cancelled:false, status:'sending'}` → toast `Too late to undo — the message is already sending.`, no composer reopened, polling continues.
  - `polls after the window`: statuses `pending`, `sent` at 1 s and 2 s after the window → no composer, no toast; `failed` with `error:'550 rejected'` → composer reopened with `error: '550 rejected'`; `unknown` for 120 s → toast `Couldn't confirm the message was sent. Check Sent.`
  - `409 counts as pending`: a retry (same key) that gets `ApiError` 409 after an earlier attempt returned a `pendingId` → composer removed, that `pendingId` is polled; a 409 with no known `pendingId` → composer removed and toast `Couldn't confirm the message was sent. Check Sent.` (the first request is still delivering it).
  - `startReply reuses an existing reply draft`: `replyDraft` returns `reply-draft-open.json` → composer `draft.kind === 'draft'`, `merged === true`, `saved.uid === 78`, attachment fetched via `attachmentBase64` and becomes `ready`.
  - `one inline composer per conversation`: `startReply` twice for the same `convKey` → `list.length === 1`.
  - **Review Focus 5** `close refuses while an attachment failed`: `attachmentBase64` rejects → attachment `failed`; `close(c)` returns `Remove or retry the attachment that failed.` and the composer stays; after `removeAttachment`, `close` saves and removes it.
  - `hasUnsaved` is true for a dirty composer whose save has not completed, false once `saved`.

- [ ] **Step 2: Run** `npx vitest run tests/composer.test.ts` → FAIL.

- [ ] **Step 3: Implement.** Idempotency key per attempt: `crypto.randomUUID()`, kept on the composer until the attempt resolves or is undone. Countdown: `setInterval` 1 s updating the toast via `toasts.update`; toast lifetime = `remainingMs + 1000`. Poll delays: 1000, 2000, 4000, 8000, then 10000 until 120000 ms after the window. Files: `FileReader.readAsDataURL`, strip the prefix; check `attachBlocker` before reading.

- [ ] **Step 4: Run** `npx vitest run && npm run check` → PASS.

- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui composer store with autosave and undoable send`.

---

### Task 4: Compose keys

**Files:**
- Modify: `src/lib/keys.ts`
- Test: `tests/keys.test.ts`

**Interfaces:**
- Produces: `Action` gains `'compose' | 'reply' | 'replyAll' | 'forward'` (keys `c`, `r`, `a`, `f`). `keyToAction` returns `null` for any key whose target is inside an element with `data-composer` (Esc included: the composer handles its own keys).

- [ ] **Step 1: Write failing tests:** extend `maps the documented keys` with `c→compose, r→reply, a→replyAll, f→forward`; new `keys inside a composer are left to it`: a `<div data-composer><button></button></div>` with the button as target gives `null` for `Escape`, `j` and `c`.
- [ ] **Step 2: Run** `npx vitest run tests/keys.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `target.closest('[data-composer]')`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui compose keys`.

---

### Task 5: Tiptap editor, lazy-loaded

**Files:**
- Modify: `package.json`, `package-lock.json`, `package.nix` (`npmDepsHash`)
- Create: `src/lib/editor.ts`, `src/components/Editor.svelte`
- Test: `tests/editor.test.ts`

**Interfaces:**
- Produces:
  - `editor.ts`: `export function createEditor(el: HTMLElement, o: { content: string; placeholder: string; onUpdate: (html: string) => void }): { setContent(html: string): void; getHTML(): string; focus(): void; destroy(): void; run(cmd: 'bold' | 'italic' | 'bulletList' | 'orderedList' | 'blockquote'): void; selectAll(): void; setLink(href: string | null): void; isActive(name: string): boolean }`. StarterKit (v3 includes Link; configure Link `openOnClick: false`, `autolink: true`) + Placeholder.
  - `Editor.svelte` props: `{ html: string; placeholder?: string; autofocus?: boolean; toolbar?: boolean; onchange: (html: string) => void }`. It loads `../lib/editor` with `await import()` on mount, shows a plain placeholder box until loaded, and renders the formatting bar (bold, italic, link, bulleted list, numbered list, quote) when `toolbar`. Link asks for the URL with an inline input, not `prompt()`.

- [ ] **Step 1: Install** `npm install @tiptap/core@^3.35 @tiptap/starter-kit@^3.35 @tiptap/extension-placeholder@^3.35 @tiptap/pm@^3.35` (runtime `dependencies`).
- [ ] **Step 2: Write failing tests** in `tests/editor.test.ts`:
  - `drops what the schema does not model`: `createEditor(div, {content: '<p onclick="x()">hi<script>alert(1)</script></p><style>p{}</style><form><input></form>', …}).getHTML()` → `'<p>hi</p>'`.
  - `keeps formatting the composer offers`: `<p><strong>b</strong> <em>i</em> <a href="https://x.com">l</a></p><ul><li><p>a</p></li></ul><blockquote><p>q</p></blockquote>` survives (assert `toContain` each tag) and `javascript:` hrefs are removed.
  - `reports user changes, not programmatic ones`: `setContent('<p>hi</p>')` does not call `onUpdate`; then `selectAll()` + `run('bold')` calls it once with `'<p><strong>hi</strong></p>'`.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** **Step 5: Run** `npx vitest run tests/editor.test.ts && npm run check` → PASS.
- [ ] **Step 6: Update the hash:** `nix shell nixpkgs#prefetch-npm-deps -c prefetch-npm-deps package-lock.json` → put the printed hash in `package.nix`; bump `version = "0.2.0"` and add the compose spec path to its header comment.
- [ ] **Step 7: Verify the split:** `npm run build && grep -l -i prosemirror dist/assets/index-*.js` → no output (the entry chunk has no Tiptap), and `ls dist/assets` shows a separate editor chunk.
- [ ] **Step 8: Commit** `feat(galactica): mailflow-ui rich-text editor (lazy Tiptap)`.

---

### Task 6: Recipient field with autocomplete

**Files:**
- Create: `src/components/RecipientField.svelte`
- Test: `tests/recipients.test.ts`

**Interfaces:**
- Consumes: `api.contacts`, `parseAddressInput`, `isValidAddress`, `formatAddress`.
- Produces: props `{ label: string; values: string[]; onchange: (values: string[]) => void; autofocus?: boolean }`. Chips show the name (or address), full value in `title`; an invalid chip has class `invalid`.

- [ ] **Step 1: Write failing tests** (mount with `svelte`'s `mount`, fake timers, `api.contacts` mocked):
  - `typing a comma makes a chip`: type `a@b.co,` → `onchange(['a@b.co'])`.
  - `pasting a list makes chips`: paste `Priya <p@x.com>, q@x.com` → two values.
  - `searches from two characters after 150 ms`: `p` → no call; `pr` → one call with `'pr'` after 150 ms, none before.
  - `stale answers are dropped`: answer for `pr` arrives after the answer for `pri` → suggestions show `pri`'s results.
  - `picking a suggestion`: ArrowDown + Enter → value `Priya Shah <priya@example.com>` (via `formatAddress`); Tab also picks; Esc closes the list.
  - `Backspace in an empty field removes the last chip`.
  - `an invalid address is kept, marked invalid`: `bad@` + Enter → value kept, chip has class `invalid`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run tests/recipients.test.ts && npm run check` → PASS.
- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui recipient field with contact autocomplete`.

---

### Task 7: Composer UI and wiring into the app

**Files:**
- Create: `src/components/Composer.svelte`, `src/components/ComposeDock.svelte`, `src/components/SandboxedHtml.svelte` (read-only iframe used by the quote and signature blocks)
- Modify: `src/components/Toolbar.svelte`, `src/components/Conversation.svelte`, `src/components/Sidebar.svelte` (New message button), `src/App.svelte`, `src/lib/actions.ts`, `src/components/Icon.svelte` (`compose`, `replyAll` icons)
- Test: `tests/app.test.ts`

**Interfaces:**
- Consumes: `composers`, `startNew`, `startReply`, `openSavedDraft` (Task 3); `Editor` (Task 5); `RecipientField` (Task 6); `prepareBody` from `body.ts`.
- Produces:
  - `Composer.svelte` props `{ c: Composer }`; root element `<section data-composer class="composer {c.place}">`. Fields per spec "Architecture": From `<select>` of `Account Name <email>` and each alias; To/Cc/Bcc (`Cc`/`Bcc` links reveal the fields); Subject; `Editor` with toolbar; quote block (collapsed `…` button → `SandboxedHtml` preview with an "Edit quote" button that swaps in a second `Editor` bound to `quoteHtml`); signature block (`SandboxedHtml` + toggle) hidden when `draft.merged`; attachment chips (name, size, spinner/failed+Retry, ×); paperclip picker; drop zone and paste handler calling `composers.addFiles`; save label (`Saving…`/`Saved`/`Not saved · Retry`); Discard; Send. Inline errors above Send (blocker text, `c.error`). Auth banner for `c.auth` with the fixed copy and a link (`/login` for signin, `/` for locked, `target="_blank"`). `onkeydown`: `Cmd/Ctrl+Enter` → send (with `confirmEmptySubject: () => confirm('Send without a subject?')`), `Esc` → close; both `stopPropagation`.
  - `ComposeDock.svelte`: fixed bottom-right stack of floating composers (width 560 px, max height 70vh); a minimised one is a 240 px tab with its subject or "New message".
  - `SandboxedHtml.svelte` props `{ html: string }`: `<iframe sandbox="allow-same-origin" srcdoc={prepareBody({html, text: null, attachments: []}, {remoteImages: false, dark})}>`, auto-height as `MessageBody.svelte` does.
  - Below 900 px, `.composer` (inline and floating) is `position: fixed; inset: 0; z-index: 30` with Cancel/Send in a header row.
  - `actions.ts`: `openConversation` opens `openSavedDraft(conv.latest.id)` instead when the row's folder has `special_use === '\\Drafts'` in `mailboxes.foldersByAccount[account_id]`.
  - `App.svelte`: handles `compose`/`reply`/`replyAll`/`forward` actions (reply variants need an opened conversation; use `conv.latest.id` and its key); renders `<ComposeDock />`; `beforeunload` calls `preventDefault()` when `composers.hasUnsaved()`.
  - `Toolbar.svelte`: Reply, Reply all, Forward buttons call `startReply(kind, conv.latest.id, conv.key)`; `openMailFlow` removed.
  - `Conversation.svelte`: renders `composers.inlineFor(conv.key)` after the thread and scrolls it into view when it opens.

- [ ] **Step 1: Write failing tests** in `tests/app.test.ts` (extend the `api` mock with the Task 1 endpoints; fake `import('../src/lib/editor')` with `vi.mock` returning a contenteditable stub so jsdom does not need ProseMirror):
  - `Reply opens an inline composer addressed to the sender`: open the first conversation, click `Reply` → a `[data-composer].inline` inside the conversation pane; To chip shows the fixture sender; subject starts `Re: `.
  - `r and Cmd+Enter reply and send`: press `r`, type into the editor stub, press `Meta+Enter` in the composer → `api.send` called once with `to` containing the sender, `undoSeconds: 10`; the composer is gone and a toast reads `Sending… 10s`.
  - `c opens a floating composer`: `[data-composer].floating` inside the dock.
  - `opening a draft in Drafts opens the composer`: folders fixture with a `\\Drafts` folder and a row in it → clicking the row opens a floating composer and does not render the reader.
  - `list keys are inert while typing in a composer`: `j` inside the composer does not change the opened conversation.
- [ ] **Step 2: Run** `npx vitest run tests/app.test.ts` → FAIL.
- [ ] **Step 3: Implement** the components and wiring.
- [ ] **Step 4: Run** `npm run check && npm test` → PASS.
- [ ] **Step 5: Commit** `feat(galactica): mailflow-ui compose, reply and forward in /next/`.

---

### Task 8: Mock, screenshots, build, deploy and the live pass

**Files:**
- Modify: `src/mock.ts` (routes: `/accounts/:id/aliases` → `[]`; `/search/contacts`; `/mail/messages/:id` → detail; `/mail/messages/:id/bcc` → `{bcc: []}`; `/mail/messages/:id/reply-draft` → `{draft: null}`; `POST /mail/draft` → `{uid: n++, folder: 'Drafts'}`; `DELETE /mail/draft/:uid` → 204; `POST /mail/send` → 202 held with `remainingMs: 10000`; `/mail/send/:id` → `{status:'sent'}`; `/mail/send/:id/cancel` → `{cancelled:true}`), `scripts/shots.mjs` (three more shots)

- [ ] **Step 1: Screenshots.** Extend `shots.mjs`: desktop light and dark with an inline reply open on `t-cabin` (`desktop-reply-{scheme}.png`), desktop with a floating new message plus a minimised second one (`desktop-compose.png`), phone with the reply sheet (`phone-reply.png`). Run `VITE_MOCK=1 npm run dev` and the script as its header says; look at every image and fix what looks wrong before going on.
- [ ] **Step 2: Nix build.** From the repo root: `nix build .#mailflow-ui -L` → succeeds (checks run inside); then `nix build .#nixosConfigurations.galactica.config.system.build.toplevel` → succeeds.
- [ ] **Step 3: Commit** `feat(galactica): mailflow-ui compose mock and screenshots` and push to `origin master`.
- [ ] **Step 4: Deploy** `nix develop -c just deploy galactica` (from raider; see CLAUDE.md "Deployment").
- [ ] **Step 5: Live pass with the user** (needs their signed-in browser) on `https://webmail.arsfeld.one/next/`, each checked and reported: send a message to yourself (arrives, appears in Sent, thread correct); send and Undo (reopens intact, nothing delivered); a draft closed and reopened from Drafts, and also opened in MailFlow's own UI (same content, one copy in Drafts); Reply on a thread with an existing MailFlow reply draft (resumes it); forward with the original's attachment (arrives with it); a reply quoting a mail with remote images (recipient sees the original image URLs, not `/api/mail/…/image`).
