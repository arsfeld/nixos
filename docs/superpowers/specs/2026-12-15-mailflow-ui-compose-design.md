# MailFlow UI: writing mail (design)

Date: 2026-12-15. Status: approved in conversation, awaiting spec review.
Builds on `2026-12-15-mailflow-ui-design.md` (the reading and triage PoC).

## Why

The PoC at `https://webmail.arsfeld.one/next/` covers reading and triage, but Reply and
Forward still open MailFlow in a new tab, on its inbox, because MailFlow has no deep link
to a message. Writing mail is what sends the user back to the old UI. This feature makes
`/next/` usable as the only client for daily mail.

**Success:** new message, reply, reply all and forward happen inside `/next/`. Drafts
survive a closed tab, attachments work, recipients autocomplete, and a send can be undone.
All of it should feel like the rest of the PoC (calm, native, keyboard-friendly) on
desktop and phone.

## Scope

In: new message, reply, reply all, forward; rich-text body; From account and alias;
signature; send with undo; IMAP drafts with autosave, reopening drafts from a Drafts folder
and resuming an existing reply draft; attachments (upload, and the original's attachments on
forward; at most 5 files, 15 MB); contact autocomplete.

Out: scheduled send; forward as attachment; AI writing help; templates; tables and inline
images in the editor; read receipts and priority; editing signatures (that stays in MailFlow's
settings).

## Backend contract (MailFlow, unchanged)

Read from MailFlow's `backend/src/routes/{send,draft,search,accounts}.js` and
`services/outgoingMail.js`. Exact shapes are recorded as fixtures at implementation time.

| Purpose | Endpoint |
|---|---|
| Send | `POST /api/mail/send` with `undoSeconds`, `draft`, header `X-Idempotency-Key` |
| Held send | `GET /api/mail/send/:id`, `POST /api/mail/send/:id/cancel` |
| Drafts | `POST /api/mail/draft` (`existingUid`/`existingFolder`/`existingAccountId` replace the old copy), `DELETE /api/mail/draft/:uid?accountId&folder` |
| Reply draft | `GET /api/mail/messages/:id/reply-draft?open=true` |
| Aliases | `GET /api/accounts/:id/aliases` |
| Contacts | `GET /api/search/contacts?q=` (2 to 100 chars, up to 10 results) |

Two shapes differ between endpoints and from what the PoC assumed:

- **Addresses** in message rows (`to_addresses`, `cc_addresses`, `reply_to`, bcc) are
  `{name, email}`, not `{name, address}` as the PoC's `types.ts` and fixtures say; the PoC's
  type and fixtures are corrected as part of this work. Recipients are sent as strings,
  `Name <email>` or a bare address.
- **Attachments** are `{filename, content, contentType}` on send (100 files, 25 MB) but
  `{filename, contentBase64, contentType}` on draft save (**5 files, 15 MB**,
  `MAX_DRAFT_ATTACHMENTS`/`MAX_DRAFT_ATTACHMENT_BYTES` in `routes/draft.js`).

The single-message route `GET /api/mail/messages/:id` gives the reply headers the list rows lack
(`cc_addresses`, `reply_to`, `in_reply_to`, `thread_references`, `delivery_addresses`, `uid`);
`GET /api/mail/messages/:id/bcc` gives a draft's Bcc. Accounts carry `sender_name`, `signature`
and `signature_enabled`.

The server assembles the outgoing message: `body`, then the identity's signature in a styled
`<div>` (unless `editedSignature` overrides it; `null` suppresses it), then `quotedBodyHtml`
(or `quotedBody` as text). It builds the text part from the same pieces. Uploads on send may total 25 MB together with
`forwardedAttachments` (`{messageId, part}`, fetched from IMAP by the server; send only, so this design does not use
it: see Attachments). With
`undoSeconds` (we send 10; the server caps it at 30) the send is held on the server and
answered `202 {pendingId, sendAt, remainingMs}`. No websocket event reports the outcome, so the
client polls `GET /send/:id` (`pending`, `sending`, `sent`, `failed`, `cancelled`, `lost`,
`unknown`). A send carrying `draft: {uid, folder, accountId}` deletes that draft once delivered.

**Proxied images.** Bodies arrive with remote images rewritten to
`/api/mail/messages/<uuid>/image?u=<encoded original>[&w=<n>]`, sometimes with the origin in
front. Recipients cannot load these, so every send and draft save must turn them back into the
original URL, as MailFlow's `frontend/src/utils/imageProxy.js` (`unproxyImages`) does.

## Model: approach A

The editor holds only what the user writes. For a fresh compose, reply or forward, three parts
go to the API as separate fields:

- `body`: the editor's HTML (`bodyIsHtml: true`).
- `quotedBodyHtml`: the quote, shown under the editor as a collapsed "…" block that expands
  to an editable region.
- signature: shown as a block under the body that can be switched off. Leaving it on sends
  no `editedSignature`, so the server uses the identity's stored one; switching it off sends
  `editedSignature: null`.

**A reopened draft** (from a Drafts folder, or a reply draft found on the thread) comes back
as one HTML document with signature and quote already merged in. It loads whole into the
editor, with no quote block and no signature block, and is sent and saved with
`editedSignature: null` so the server does not add a second signature. MailFlow's
draft-splitting heuristics (`draftSignature.js`, `openSavedDraft.js`) are deliberately not
ported.

## Architecture

**Dependency:** Tiptap (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/extension-link`,
`@tiptap/extension-placeholder`), MailFlow's own editor, used without a framework binding.
It is the app's first runtime dependency, loaded with a dynamic `import()` the first time a
composer opens, so the reading path does not get heavier. `package.nix`'s `npmDepsHash` changes.

New and changed units, each small like the existing modules:

- **`src/lib/api.ts`**: adds `send`, `sendStatus`, `cancelSend`, `saveDraft`, `deleteDraft`,
  `replyDraft`, `aliases` and `contacts`. It stays the only file that knows MailFlow's
  endpoints and shapes.
- **`src/lib/compose.ts`**: pure functions with no Svelte and no DOM beyond `DOMParser`:
  - `fromMessage(kind, message, body, me)` gives a draft for reply, reply all or forward:
    recipients, subject, `inReplyTo`, `references`, quote header and quoted HTML, From
    identity, and (forward) the list of the original's attachments to carry over.
  - `toSendRequest(draft)` and `toDraftRequest(draft, saved)` give the API bodies, with
    images un-proxied.
  - `unproxyImages(html)`, `validateRecipients(list)`.
- **`src/lib/composer.svelte.ts`**: the open composers. There is at most one inline composer
  per conversation plus any number of floating ones. It holds each composer's draft, its
  saved state (`uid`, `folder`, `accountId`, dirty, saving, error), the autosave timer, the
  send attempt (idempotency key, `pendingId`) and the poll for its outcome.
- **`src/components/Composer.svelte`**: one composer, rendered inline or floating. From
  (accounts and their aliases), To, Cc and Bcc (Cc and Bcc hidden until asked for),
  Subject, editor, quote block, signature block, attachment chips, a save-state label,
  Discard and Send.
- **`src/components/RecipientField.svelte`**: address chips with autocomplete.
- **`src/components/Editor.svelte`**: Tiptap mounted on a div, with a small bar for bold,
  italic, link, bulleted and numbered lists, and quote.
- **`src/components/ComposeDock.svelte`**: floating composers at the bottom right, each
  minimisable to a tab.

Changes to existing code:

- **`Toolbar.svelte`**: Reply, Reply all and Forward open the inline composer at the bottom
  of the conversation (the latest message is the one replied to), replacing `openMailFlow`.
  A New message button opens a floating composer.
- **`keys.ts`**: `c` new, `r` reply, `a` reply all, `f` forward. List keys are ignored while
  focus is inside a composer, where `Cmd/Ctrl+Enter` sends and `Esc` closes (which saves).
- **Opening a message in a Drafts folder** (`special_use` `\Drafts`) opens it in a
  floating composer instead of the reader.

## Behaviour

**Opening.**
- Reply goes to `Reply-To`, or else the sender.
- Reply all adds the original's To and Cc, removing duplicates and every address the user
  owns (account addresses and aliases).
- The subject gets `Re:` or `Fwd:` unless it already starts with one (case-insensitive, also
  `RE:`, `Fw:`).
- `inReplyTo` is the original's Message-ID; `references` is its references plus that ID.
- The quote is "On <date>, <name> wrote:" followed by the original HTML in a
  `<blockquote type="cite">` (forward: a "Forwarded message" header block with From, Date,
  Subject and To).
- From defaults to the identity the message was addressed to (an alias if one matches, else
  the account that received it). A new message uses the account selected in the sidebar,
  else the first. Changing From swaps the signature block.
- Before an inline reply opens, `reply-draft?open=true` is checked. If a reply draft exists
  for that thread, it is reopened (as a reopened draft, above) instead of starting a second
  one.

**Autosave.**
- A draft is saved 2 s after the last edit and when its composer closes, but never while
  it is still empty: no recipients, subject, body text or attachments.
- Each save passes the previous `uid`/`folder`/`accountId` so the server replaces that copy.
- Saves are serialised: an edit during a save schedules one more save after it.
- The label next to Send reads "Saving…", "Saved" or "Not saved · Retry". A failed save keeps
  the text and never raises a toast.
- Discard deletes the saved copy and closes the composer, with an Undo toast that reopens it
  and saves again.

**Sending.**
- Send is refused inline if there is no recipient or a chip is not a valid address. An
  empty subject asks once for confirmation.
- `POST /send` carries `undoSeconds: 10`, the saved draft reference, and an idempotency key
  that is fixed for this send attempt (a retry reuses it, a new attempt after an undo gets
  a new one).
- The composer closes at once and a toast counts down "Sending… Undo" from `remainingMs`.
  Undo calls `cancel` and reopens the composer exactly as it was.
- After the window the client polls `GET /send/:id` (1 s, then backing off, for up to 2
  minutes):
  - `sent` ends silently;
  - `failed`, `lost` or `cancelled` without an undo reopens the composer with MailFlow's
    message inline;
  - still unresolved after 2 minutes: a toast says the outcome is unknown and to check Sent.
- A 409 ("already being sent") is treated as pending.

**Attachments.**
- Files come from the picker, drag and drop onto the composer, or paste. Each is read to
  base64 in the browser and shown as a chip with its size.
- Because every attachment must also fit in a draft, the composer allows **at most 5 files and
  15 MB in total** (the draft limits), refusing a file that would pass either with an inline
  message, before anything is sent.
- **Every attachment is an upload.** `POST /draft` takes only uploaded `attachments`, not
  `forwardedAttachments`, so a forward's or a reopened draft's attachments would be lost on the
  next autosave if they stayed references. Instead, when a forward or a reopened draft opens,
  its attachments are fetched through the attachment endpoint into base64, with a progress
  chip each, and from then on are ordinary uploads for both save and send. The composer does
  not save until they have all arrived. One that fails to fetch stays as a red chip, and the
  draft does not save until it is retried or removed, so nothing is silently dropped.
  `forwardedAttachments` is not used.
- Chips are removable; a draft with attachments saves them into the IMAP draft.

**Autocomplete.**
- From 2 typed characters, debounced 150 ms, against `/search/contacts`; stale responses are
  discarded.
- Suggestions show name and address. Arrows move, Enter or Tab picks, Esc closes.
- A comma, semicolon or Enter turns typed text into a chip; a pasted list splits into chips.
- Backspace in an empty field removes the last chip. An invalid address stays as a red chip.

## Safety

- Quoted HTML comes from MailFlow's sanitized body endpoint and also passes through the PoC's
  `clean()` in `body.ts`. Collapsed, the quote shows in the same sandboxed iframe as the reader.
- Expanded for editing, the quote is parsed into Tiptap's schema. That drops everything the
  schema does not model (scripts, styles, event attributes, forms), at the cost of some
  formatting fidelity in edited quotes. Unedited quotes are sent as they were received, minus
  the image proxy.
- Pasted HTML is parsed into the same schema.
- `unproxyImages` runs on `body` and `quotedBodyHtml` before every send and draft save. Its
  test uses the URL formats from MailFlow's own `imageProxy.test.js` and `imageProxyPath`, so
  an upstream change to the format fails the build.

## Errors

- **401 or 423 while composing** never navigates away. The composer keeps its state and shows
  a banner linking to MailFlow's sign-in or unlock in a new tab. The failed action (save or
  send) can be retried from the composer.
- **Send failure (4xx, 5xx):** the composer stays or reopens with MailFlow's `error` text
  inline.
- **Closing the tab** with a composer that is dirty and not yet saved triggers the
  browser's `beforeunload` prompt.
- Other API errors keep the PoC's behaviour: a toast with MailFlow's text.

## Phone

Below 900 px every composer, including replies, opens as a full-screen sheet over the
current pane, with Cancel and Send in its header. The quote and signature blocks still
collapse. The file picker is the native input.

## Testing

vitest, in `checkPhase`, so it gates galactica's build:

- **`compose.test.ts`**:
  - reply, reply all and forward recipients (own addresses and aliases removed, duplicates
    removed, `Reply-To` honoured);
  - subject prefixes (no `Re: Re:`);
  - `references` chains; quote and forward headers; From identity selection;
  - `unproxyImages` with origin, `&w=`, `&amp;w=` and malformed encodings;
  - send and draft request shapes for fresh and reopened drafts (the signature rule, and
    carried-over attachments sent as uploads).
- **`composer.test.ts`**:
  - autosave debounce, serialisation, `existingUid` replacement; no save while a carried-over
    attachment is still fetching or has failed;
  - no save while empty; discard and its undo;
  - one idempotency key per attempt; undo restoring state;
  - poll outcomes (sent, failed, unknown after timeout); 409 as pending.
- **`api.test.ts`**: the new endpoints against recorded fixtures (send 202, send status, draft
  save, reply-draft, aliases, contacts).
- **`keys.test.ts`**: the new keys, and their suppression inside a composer.

Before calling it done: Playwright screenshots against the Vite mock (inline reply, floating
new message with a minimised second one, phone sheet), extending `mock.ts` with the new
endpoints. Then, after `just deploy galactica`, a manual pass on `/next/`: a message to
yourself, an undone send, a draft closed and reopened (also opened in MailFlow), a reply that
finds an existing reply draft, and a forward with the original's attachment.
