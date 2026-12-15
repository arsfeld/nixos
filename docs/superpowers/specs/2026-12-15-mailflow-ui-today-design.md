# MailFlow UI: Today (AI triage briefing)

Date: 2026-12-15. Status: approved in conversation, awaiting spec review.
Builds on `2026-12-15-mailflow-ui-design.md` and `2026-12-15-mailflow-ui-categories-design.md`.
Background research: `reports/mailflow-ui AI features.md` (untracked).

## Why

Category tabs separate bulk mail from Primary, but Primary still mixes mail that needs an
answer with mail that is only informative, and the list does not say which is which. Gmail's
AI Inbox, Apple Mail's Priority Messages and Superhuman's or Shortwave's triage all answer the
same question: **what needs me today, and why?**

**Success:** opening the Inbox's Today tab shows, within a few seconds, a two- or three-sentence
briefing and the conversations that need a reply, a task or a deadline. Each one carries a
one-line reason. Anything handled (replied, archived, marked Done) leaves the tab. Nothing
changes in MailFlow or in its NixOS module.

## Scope

In:
- a Today tab;
- AI verdicts on recent Primary conversations, computed in the browser when the tab opens;
- a short briefing paragraph;
- Done, to dismiss an item.

Out (the possible next steps):
- verdicts computed at ingest or on a schedule;
- syncing verdicts or Done across devices;
- ntfy or email digests;
- learning from your choices;
- verdicts for categories other than Primary;
- changes to the Primary list itself.

## Decisions taken in conversation

- **Form:** a briefing view, placed as a **Today tab, first in the category row** (placement
  A), not a card above the list or a separate screen.
- **When:** judged **when Today is opened**, through MailFlow's existing `/ai/chat`. There is no
  server-side job.
- **Storage:** **in the browser** (IndexedDB), per device. Phone and desktop each judge mail
  separately, and Done on one does not hide the item on the other. This is accepted: the model
  is cheap and the scope is a week of Primary mail.

## MailFlow's API, as this feature uses it

- `GET /api/ai/status`: `features.summarize` decides whether Today exists. This is the existing
  `session.aiEnabled`.
- `POST /api/ai/chat` with `purpose: 'summarize'`. It streams OpenAI-style SSE and refuses
  content over 32,000 characters. Each request sends a single user message. The provider is
  OpenRouter (`deepseek/deepseek-v4.1-flash`, `mailflow.nix`), so the mail text sent leaves
  galactica. Summarize already does the same.
- `GET /api/mail/messages?folder=INBOX&category=primary[&accountId=]` lists the candidates.
- `GET /api/mail/thread?id=<thread_id>&unified=` returns the whole thread, mail you sent
  included. It is used for context and to see who wrote last.
- `GET /api/mail/messages/:id/body` returns a body, through the existing `loadBody` cache.
- The accounts list gives your addresses: each account's `email` plus its aliases.

## Behaviour

### The tab

When an Inbox is open, no search is active and AI is available, **Today** is the first tab,
before Primary. Opening an Inbox still selects Primary. Today shows:

1. **The briefing:** two or three sentences, for example "Two people are waiting on you; the
   hydro bill is due Friday."
2. **Groups, in this order:** **Reply**, **To do**, **Deadline**. Deadline items are sorted by
   due date, the others newest first. A group with no items is hidden.
3. **Rows:** each is the normal conversation row plus a reason line of at most 80 characters.
   Opening, selecting, keyboard navigation, archive, delete, star and read all work as in any
   other tab.

**The tab's count** is the number of items that need you, not unread mail.

**Empty state:** "Nothing needs you" plus the number of conversations read.

**While it works**, a quiet line reads "Reading 12 new conversations…", and items appear as
each batch completes.

### What gets judged

The candidates are Primary Inbox conversations of the open scope (one account, or All
Inboxes) whose latest message is at most 7 days old, minus:
- conversations already judged at their current latest message id;
- conversations marked Done.

Up to 200 rows are listed; conversations are formed with `groupConversations`. At most 50
conversations are judged per opening. Any remainder is left for the next opening, and the
"Reading…" line says so.

For each candidate:
- fetch the thread;
- if its latest message is from one of your addresses, record `none` (you replied) without
  calling the AI;
- otherwise send:
  - the subject;
  - the sender and date of the latest message;
  - the latest message's body text (through `bodyText`), cut to 1,500 characters;
  - the first lines of up to 3 earlier messages' snippets, when the thread has them.

Conversations go 10 to a request, and each request is checked against the 32,000-character
limit; a batch over it is split in half. At most 3 requests run at once.

### The verdict prompt

The prompt asks for one JSON object per line and nothing else:

```
{"key":"<conversation key>","needs":"reply|todo|deadline|none","reason":"<≤80 chars>","due":"YYYY-MM-DD"}
```

`due` is given only for `deadline`, as an absolute date. The prompt includes today's date and
the America/Toronto timezone, so "Friday" can be resolved. The prompt also defines each
bucket:
- **reply:** someone is waiting for your answer;
- **todo:** you must do something other than answer: pay, sign, book or review;
- **deadline:** a todo with a date;
- **none:** newsletters, receipts, notifications, FYI.

**Parsing is lenient.** Text that is not JSON is ignored, and so are code fences. Unknown keys
are ignored. An unknown `needs` value counts as `none`. A `due` that does not parse turns a
deadline into a `todo`. A conversation with no valid line stays unjudged and is retried on the
next opening.

### The briefing

Once verdicts settle, if the set of items that need you differs from the set the stored
briefing was built from, one more request sends those items and asks for two or three plain
sentences: who is waiting, what is due, and the earliest date. The briefing is cached together
with the set it describes. With no items it is not requested.

### Leaving Today

An item leaves the tab when:
- it is archived or deleted, through the existing optimistic triage; Undo brings it back;
- its next judgment says `none`, for example after you reply;
- you mark it **Done**, with a toolbar button (Today only) or the `y` key, which is unbound
  today. Undo is shown, and the mail itself is untouched.

A new message in a Done conversation brings it back for judging, because the Done record holds
the latest message id it was given for.

### Failure

- A request that fails, or is refused, leaves its conversations unjudged. The tab then shows the
  items it has, plus "Couldn't read N conversations · Retry".
- If AI turns off, the tab disappears on the next status check.
- Today never blocks the rest of the UI: if it errors, the other tabs still work.

## Storage

The IndexedDB database `mailflow-ui`, store `today`, one record per conversation key:

```
{ key, latestId, needs, reason, due?, judgedAt, done?: latestId }
```

plus one `briefing` record: `{ itemKeys, text, builtAt }`.

Records whose `judgedAt` is older than 30 days are pruned when the tab opens. The store is
scoped to the signed-in user id, so a shared browser does not mix users.

## Code

- `src/lib/api.ts`: `streamSummary` generalises into `aiChat(prompt, onDelta?, signal?)`, used
  by both Summarize and Today. It is still the only code that knows MailFlow's endpoints.
- `src/lib/triage.ts` (new, pure):
  - candidate selection: 7-day window, already-judged, Done, the 50 cap;
  - batching under the size limit;
  - prompt building;
  - the lenient verdict parser;
  - grouping and sorting the items;
  - the "has the item set changed" check for the briefing.
- `src/lib/triage-store.ts` (new): the IndexedDB wrapper, with get/put/prune by user id.
- `src/lib/today.svelte.ts` (new):
  - state for the open scope: items, briefing, progress, failures;
  - `open()` runs the pipeline with bounded concurrency;
  - `done(key)` / undo;
  - it listens to `messages` triage, so archived or deleted items leave.
- `src/lib/messages.svelte.ts`: `showCategory('today')` sets the list to Today's items and does
  not call `/mail/messages`. Triage on those rows works unchanged.
- UI:
  - `CategoryTabs.svelte` gains the Today tab;
  - new `components/TodayHeader.svelte` holds the briefing, the progress line and the retry
    line;
  - `MessageList.svelte` shows group headings and the reason line when Today is open;
  - `Toolbar.svelte` gets a Done button;
  - `lib/keys.ts`: `y` → `done`.
- `src/mock.ts`: canned verdict and briefing responses for `/ai/chat` and a thread fixture, so
  `VITE_MOCK=1` and `scripts/shots.mjs` show the feature.

## Testing

vitest, gating galactica's build as today:

- `triage`:
  - the window and the skipping of judged and Done conversations;
  - the 50 cap;
  - splitting batches over the size limit;
  - the parser on well-formed, fenced, partial and garbage output, unknown buckets and bad
    dates;
  - group order and deadline sorting;
  - the briefing's change check.
- `today`, with `aiChat` and the store faked:
  - "you wrote last" short-circuits without an AI call;
  - a failed batch leaves its conversations unjudged and counts them;
  - Done and its undo;
  - a new message revives a Done item;
  - archiving removes an item.
- `triage-store`: prune and per-user scoping. This uses `fake-indexeddb`, a new devDependency,
  so `package-lock.json` and the npm deps hash in `package.nix` change with it.
- `keys`: `y`.

Then Playwright screenshots of the mock at desktop and phone widths, and a manual pass on
`https://webmail.arsfeld.one/next/` after `just deploy galactica`. In that pass, check:
- the briefing against a week of real mail;
- the reasons for misses (a reply-needed message judged `none`);
- the cost of one opening, in OpenRouter's usage page.
