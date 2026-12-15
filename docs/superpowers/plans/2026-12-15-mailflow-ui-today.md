# MailFlow UI Today Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a **Today** tab to the Inbox of mailflow-ui. It judges a week of Primary
conversations with MailFlow's `/ai/chat`, writes a short briefing, and lists the conversations
that need a reply, a to-do or a deadline, each with its reason.

**Architecture:** There are three new units:
- `src/lib/triage.ts`: pure functions for selecting candidates, building prompts, parsing
  verdicts and arranging the list;
- `src/lib/triage-store.ts`: verdicts kept in IndexedDB;
- `src/lib/today.svelte.ts`: runs the pipeline and holds Today's state.

`MessagesStore` gains a Today mode. It lists Primary mail and lets Today filter and order the
conversations through an `arrange` hook. Selection, keys and triage then keep working unchanged,
because they all read `messages.conversations`.

**Tech Stack:** Svelte 5 runes, TypeScript, vitest + jsdom, IndexedDB (`fake-indexeddb` in
tests), and the Nix `buildNpmPackage` in `packages/mailflow-ui/package.nix`.

**Spec:** `docs/superpowers/specs/2026-12-15-mailflow-ui-today-design.md`

## Global Constraints

- Nothing changes in MailFlow or in `modules/hosts/galactica/services/mailflow.nix`.
- `src/lib/api.ts` stays the only code that knows MailFlow's endpoints.
- AI requests use `POST /api/ai/chat`, `purpose: 'summarize'`, and one user message of at most
  32,000 characters (`AI_MESSAGE_MAX`).
- **Window and caps:**
  - Primary Inbox conversations whose latest message is at most **7 days** old;
  - list **200** rows;
  - judge at most **50** conversations per opening;
  - **10** per request;
  - **3** requests at once.
- **Text per conversation:**
  - latest body cut to **1,500** characters;
  - up to **3** earlier snippets;
  - reasons at most **80** characters.
- **Buckets:** `reply | todo | deadline | none`.
  - Group order: Reply, To do, Deadline.
  - Deadline items are sorted by `due` ascending; the other groups newest first.
- **Dates:** prompts state today's date and the timezone `America/Toronto`. `due` is
  `YYYY-MM-DD`.
- **Storage:** the IndexedDB database `mailflow-ui`, store `today`, keyed by
  `<userId>\n<conversation key>`. Records with `judgedAt` older than **30 days** are pruned.
- **Copy:**
  - tab "Today";
  - groups "Reply", "To do", "Deadline";
  - progress "Reading N new conversations…";
  - failures "Couldn't read N conversations · Retry";
  - empty state "Nothing needs you" plus "N conversations read";
  - toast "Marked done" with Undo.
- **Done:** the key `y` (currently unbound) and a toolbar button shown only in Today.
- **Build:** svelte-check runs with `--fail-on-warnings`, and `npm test` gates
  `nix build .#mailflow-ui`.
- **Commits:** conventional, scope `galactica`, straight to master, never mentioning Claude.

## Review Focus

1. **A thread with no `thread_id`.** Its conversation key is the message id. Today must use the
   row itself as the "thread" and must not call `/mail/thread` with an empty id (Task 4 test).
2. **The model wraps its answer in a code fence, adds prose, or returns one line per
   conversation with extra spaces.** Parsing must still find each JSON line (Task 2 test).
3. **Today is opened twice quickly, or the user switches account mid-run.** Only the latest run
   may write state; an older run's results are dropped (Task 4 test, using a generation
   counter, as `MessagesStore` does).
4. **A judged conversation whose latest message changes** (a new reply arrives). It must be
   judged again, not served from the cache, because the cache is keyed by `latestId`
   (Task 4 test).
5. **IndexedDB is unavailable** (private mode, quota). Today must still work for the session
   with an in-memory store and no error toast (Task 3 test).

---

### Task 1: `aiChat` in `api.ts`

**Files:**
- Modify: `packages/mailflow-ui/src/lib/api.ts:235-301`
- Test: `packages/mailflow-ui/tests/api.test.ts` (the `streamSummary` describe, ~line 169)

**Interfaces:**
- Produces:
  - `export const AI_MESSAGE_MAX = 32_000`;
  - `export async function aiChat(content: string, onDelta?: (full: string) => void, signal?: AbortSignal): Promise<string>`.
    It sends `content` verbatim, sliced to `AI_MESSAGE_MAX`, with `purpose: 'summarize'`.
  - `streamSummary(text, onDelta, signal)` keeps its signature and becomes
    `aiChat(SUMMARIZE_PROMPT + '\n\n' + text, …)`, sliced as today.

- [ ] **Step 1: Add the failing tests.** In `describe('aiChat')`:
  - `sends the content as one user message with purpose summarize`: assert the fetch body is
    `{messages:[{role:'user',content:'hello'}],purpose:'summarize'}` and that the call resolves
    to the concatenated deltas;
  - `works without onDelta`;
  - `cuts content to AI_MESSAGE_MAX`.

  Reuse the SSE fetch stub the `streamSummary` tests already use. The existing `streamSummary`
  tests stay as they are.
- [ ] **Step 2:** Run `cd packages/mailflow-ui && npx vitest run tests/api.test.ts`. Expected:
  FAIL, `aiChat` is not exported.
- [ ] **Step 3:** Move the body of `streamSummary` into `aiChat`, export `AI_MESSAGE_MAX`, and
  make `streamSummary` a one-line wrapper.
- [ ] **Step 4:** Run `npx vitest run tests/api.test.ts`. Expected: PASS, the old
  `streamSummary` tests included.
- [ ] **Step 5:** Commit: `refactor(galactica): mailflow-ui aiChat for AI requests beyond Summarize`.

### Task 2: `triage.ts`, the pure core

**Files:**
- Create: `packages/mailflow-ui/src/lib/triage.ts`
- Test: `packages/mailflow-ui/tests/triage.test.ts`

**Interfaces:**
- Consumes: `Conversation` (from `messages.svelte.ts`), `Message`.
- Produces:
  ```ts
  export type Needs = 'reply' | 'todo' | 'deadline' | 'none';
  export interface Verdict { key: string; latestId: string; needs: Needs; reason: string; due?: string; judgedAt: number; done?: string }
  export interface Candidate { key: string; latestId: string; subject: string; from: string; date: string; body: string; earlier: string[] }
  export const WINDOW_DAYS = 7, MAX_JUDGED = 50, BATCH = 10, BODY_CHARS = 1500, REASON_CHARS = 80, EARLIER = 3;
  export function inWindow(convs: Conversation[], now: number): Conversation[];
  export function pending(convs: Conversation[], verdicts: Map<string, Verdict>): Conversation[]; // not judged at latest.id, not done at latest.id; capped at MAX_JUDGED, newest first
  export function batches(cands: Candidate[], today: string): Candidate[][]; // BATCH each; split in half while verdictPrompt(batch).length > AI_MESSAGE_MAX
  export function verdictPrompt(cands: Candidate[], today: string): string;
  export function parseVerdicts(text: string, keys: Set<string>): Array<Pick<Verdict, 'key' | 'needs' | 'reason' | 'due'>>;
  export function arrange(convs: Conversation[], verdicts: Map<string, Verdict>): Conversation[]; // items needing you: Reply, To do, Deadline order
  export function needsOf(key: string, verdicts: Map<string, Verdict>): Needs;
  export function briefingPrompt(items: Array<{ conv: Conversation; v: Verdict }>, today: string): string;
  export function itemSetKey(items: Array<{ key: string; latestId: string }>): string; // sorted "key@latestId" joined
  ```
  A verdict counts only while its `latestId` equals `conv.latest.id`. An item marked done
  (`done === conv.latest.id`) is excluded from `arrange`.

- [ ] **Step 1: Write the failing tests.** Use dates relative to a fixed `now`.
  - `inWindow keeps conversations whose latest message is within 7 days`: 6d23h in, 7d1h out.
  - `pending skips judged-at-latest and done-at-latest, re-includes a changed latest, caps at
    50 newest first`.
  - `batches makes groups of 10 and halves an oversized group`: 25 candidates make
    `[10,10,5]`; 2 candidates with 20,000-character bodies make two groups of 1.
  - `verdictPrompt states the date, America/Toronto, the four buckets, and every key`.
  - `parseVerdicts`:
    - reads plain lines;
    - reads lines inside a code fence and around prose;
    - ignores keys not asked for;
    - maps an unknown needs to `none`;
    - turns a deadline with `due: "Friday"` into `todo` without `due`;
    - cuts the reason to 80 characters;
    - returns `[]` for garbage.
  - `arrange orders Reply, To do, Deadline (by due ascending) and drops none, stale and done`.
  - `itemSetKey ignores order`.
- [ ] **Step 2:** Run `npx vitest run tests/triage.test.ts`. Expected: FAIL, the module does
  not exist.
- [ ] **Step 3: Implement.**
  - `parseVerdicts` scans every `{…}` substring per line with `JSON.parse` in a try/catch.
  - `due` must match `/^\d{4}-\d{2}-\d{2}$/` and be a valid `Date`.
  - `verdictPrompt` wording: name the buckets with the spec's definitions, say "Answer with one
    JSON object per line and nothing else", and give the line shape from the spec. Each
    conversation is rendered as `### <key>` followed by `From`, `Date` and `Subject` lines, then
    `Earlier:` snippets, then the body.
- [ ] **Step 4:** Run `npx vitest run tests/triage.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(galactica): mailflow-ui triage verdict prompt, parser and ordering`.

### Task 3: `triage-store.ts`, verdicts in IndexedDB

**Files:**
- Create: `packages/mailflow-ui/src/lib/triage-store.ts`
- Modify:
  - `packages/mailflow-ui/package.json` (devDependency `fake-indexeddb`);
  - `package-lock.json`;
  - `packages/mailflow-ui/package.nix:25` (`npmDepsHash`).
- Test: `packages/mailflow-ui/tests/triage-store.test.ts`

**Interfaces:**
- Consumes: `Verdict` (Task 2).
- Produces:
  ```ts
  export interface Briefing { itemKeys: string; text: string; builtAt: number }
  export interface TriageStore {
    load(userId: string): Promise<Map<string, Verdict>>; // also prunes judgedAt older than 30 days
    put(userId: string, v: Verdict): Promise<void>;
    briefing(userId: string): Promise<Briefing | null>;
    setBriefing(userId: string, b: Briefing): Promise<void>;
  }
  export function openTriageStore(factory?: IDBFactory): TriageStore; // falls back to an in-memory store when indexedDB is missing or open() fails
  ```

- [ ] **Step 1:** Run `cd packages/mailflow-ui && npm install -D fake-indexeddb`.
- [ ] **Step 2: Write the failing tests**, using `new IDBFactory()` from `fake-indexeddb` for
  each test:
  - `put then load round-trips a verdict`;
  - `load prunes verdicts judged more than 30 days ago`;
  - `users do not see each other's verdicts or briefing`;
  - `a factory whose open() throws gives a working in-memory store`.
- [ ] **Step 3:** Run `npx vitest run tests/triage-store.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Database `mailflow-ui`, version 1, object store `today` with no keyPath.
  - Verdict keys are `${userId}\n${key}`; the briefing key is `${userId}\n#briefing`.
  - `load` reads the range `[userId+'\n', userId+'\n￿']`, skips `#briefing`, deletes stale
    records and returns the map keyed by conversation key.
- [ ] **Step 5:** Run `npx vitest run tests/triage-store.test.ts`. Expected: PASS.
- [ ] **Step 6: Update `npmDepsHash`.**
  - Run `nix build .#mailflow-ui` from the repo root.
  - It fails with the expected `got: sha256-…`; put that in `package.nix`.
  - Rebuild. Expected: success.
- [ ] **Step 7:** Commit: `feat(galactica): mailflow-ui IndexedDB store for triage verdicts`.

### Task 4: `today.svelte.ts` and the Today mode of `MessagesStore`

**Files:**
- Create: `packages/mailflow-ui/src/lib/today.svelte.ts`
- Modify: `packages/mailflow-ui/src/lib/messages.svelte.ts` (the `mailbox` state, `listParams`,
  `refresh`, `conversations`)
- Test: `packages/mailflow-ui/tests/today.test.ts`, `packages/mailflow-ui/tests/messages.test.ts`

**Interfaces:**
- Consumes:
  - from Tasks 1–3: `aiChat`, `triage.*`, `TriageStore`;
  - `api.thread`, `api.aliases`;
  - `loadBody` / `bodyText`;
  - `mailboxes.accounts` (`email_address`);
  - `session.me.id`.
- Produces:
  - In `MessagesStore`:
    - `mailbox.today?: boolean`;
    - `showToday(): Promise<void>`, which sets `{...mailbox, category: 'primary', today: true}`
      and refreshes;
    - `showCategory` and `open` clear `today`;
    - `arrange = $state<((c: Conversation[]) => Conversation[]) | null>(null)`;
    - `conversations = $derived(this.arrange ? this.arrange(groupConversations(this.rows)) : groupConversations(this.rows))`;
    - `onRefreshed: (rows: Message[]) => void = () => {}`.
    - In Today mode `refresh` lists with `limit: 200`.
  - In `today.svelte.ts`:
    ```ts
    export class TodayStore {
      verdicts = $state(new Map<string, Verdict>());
      briefing = $state(''); progress = $state(0); failed = $state(0); judged = $state(0);
      constructor(deps: { chat: typeof aiChat; store: TriageStore; messages: MessagesStore; userId: () => string; ownAddresses: () => Promise<Set<string>>; now?: () => number });
      run(): Promise<void>;          // judge pending conversations of messages.conversations' source rows, then the briefing
      retry(): Promise<void>;
      done(key: string): void;       // sets done = latest.id, toast "Marked done" with Undo
      reason(key: string): string;
      needs(key: string): Needs;
    }
    export const today: TodayStore;  // wired to the real api, session and mailboxes
    ```
  - While `messages.mailbox.today` is set, `today` installs `messages.arrange` (via
    `triage.arrange` over the window-filtered conversations) and runs on each `onRefreshed`.
    Outside Today mode it sets `arrange = null`.
  - Own addresses are the accounts' `email_address` plus `api.aliases(id)` emails, lowercased
    and fetched once per session.

- [ ] **Step 1: Write the failing tests in `today.test.ts`**, with `chat` and `store` faked
  and `api` mocked as in `messages.test.ts`:
  - `a conversation whose latest thread message is from you becomes none without an AI call`;
  - `a row without thread_id is judged from the row itself and /mail/thread is not called`;
  - `verdicts arrive per batch and progress counts down`: 12 candidates give 2 chat calls, and
    `progress` goes 12 → 2 → 0;
  - `a failed batch leaves its conversations unjudged, sets failed, and retry() re-judges only them`;
  - `a changed latest message is judged again`;
  - `done hides an item; Undo restores it; a newer message brings it back`;
  - `a run superseded by another drops its results` (generation counter);
  - `the briefing is requested only when the item set changes, and not at all with no items`;
  - `archiving a Today row removes it from messages.conversations` (through
    `messages.archive`).
- [ ] **Step 2:** Add to `messages.test.ts`:
  - `showToday lists primary with limit 200 and open() leaves Today mode`;
  - `arrange filters and orders conversations`.
- [ ] **Step 3:** Run `npx vitest run tests/today.test.ts tests/messages.test.ts`. Expected:
  FAIL.
- [ ] **Step 4: Implement the Today mode in `MessagesStore`**, as listed in Interfaces.
- [ ] **Step 5: Implement `TodayStore`.**
  - Bounded concurrency is a simple pool of 3 over `triage.batches(...)`.
  - Each verdict is written to `verdicts` (reassign the Map so it stays reactive) and to the
    store.
  - Any `ApiError` or parse miss counts toward `failed`.
- [ ] **Step 6:** Run `npx vitest run`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(galactica): mailflow-ui Today judges recent Primary mail`.

### Task 5: Today in the UI, keys and mock

**Files:**
- Modify:
  - `packages/mailflow-ui/src/components/CategoryTabs.svelte`;
  - `src/components/MessageList.svelte`;
  - `src/components/MessageRow.svelte` (a reason line, via a `reason?: string` prop);
  - `src/components/Toolbar.svelte`;
  - `src/lib/keys.ts`;
  - `src/App.svelte` (`case 'done'`);
  - `src/mock.ts`.
- Create: `packages/mailflow-ui/src/components/TodayHeader.svelte`
- Test: `packages/mailflow-ui/tests/keys.test.ts`, `packages/mailflow-ui/tests/app.test.ts`

**Interfaces:**
- Consumes: `today` (Task 4), `messages.showToday()`, `session.aiEnabled`.
- Produces: `Action` gains `'done'`, and `KEYS.y = 'done'`.

- [ ] **Step 1: Write the failing tests.**
  - `keys.test.ts`: `y maps to done`.
  - `app.test.ts`, following its existing mocked-fetch pattern:
    - `Today tab shows the briefing, groups and reasons`;
    - `y marks the selected Today item done`;
    - `no Today tab when AI is off`.
- [ ] **Step 2:** Run `npx vitest run tests/keys.test.ts tests/app.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Tab:** in `CategoryTabs.svelte`, a `data-category="today"` button comes first while
    `session.aiEnabled`. It is pressed when `messages.mailbox.today`, and its count is the
    number of items needing you.
  - **List:** in `MessageList.svelte`, when Today is open, render `<TodayHeader/>` above the
    rows and a group heading before the first row of each bucket. Pass
    `reason={today.reason(conv.key)}`. The empty state is "Nothing needs you" plus
    "{today.judged} conversations read".
  - **`TodayHeader.svelte`:**
    - the briefing paragraph;
    - "Reading {progress} new conversations…" while `progress > 0`;
    - "Couldn't read {failed} conversations · Retry" while `failed > 0`, where Retry calls
      `today.retry()`;
    - styled like `SummaryCard`'s card.
  - **Done button:** in `Toolbar.svelte`, shown only in Today, title "Done (y)".
  - **App:** `case 'done'` calls `today.done(...)` for the opened or selected keys, the same way
    `archive` picks them.
  - **Mock:**
    - `/ai/chat` answers by content: a request containing `### ` returns verdict lines for the
      mock conversation keys (one reply, one todo, one deadline 3 days out, the rest none);
    - anything else returns a two-sentence briefing, and the existing summary text stays for
      Summarize's prompt.
- [ ] **Step 4:** Run `npx vitest run && npm run check`. Expected: tests PASS and svelte-check
  reports 0 errors and 0 warnings.
- [ ] **Step 5: Screenshots.**
  - Run `node scripts/shots.mjs <scratchpad>/today` at desktop and phone widths, with Today
    opened.
  - Look at them and send them to the user.
- [ ] **Step 6:** Commit: `feat(galactica): mailflow-ui Today tab with briefing and Done`.

### Task 6: Build, deploy and check on real mail

- [ ] **Step 1:** Run `nix build .#mailflow-ui` from the repo root. Expected: success, with
  tests and svelte-check run inside the build.
- [ ] **Step 2:** Ask the user before deploying, then run
  `git push && nix develop -c just deploy galactica`.
- [ ] **Step 3: Check on `https://webmail.arsfeld.one/next/`** (Claude in Chrome):
  - Today appears, judges a week of mail and shows a briefing;
  - check 3 "none" verdicts for misses;
  - `y` and Undo work;
  - an archive removes the item.
- [ ] **Step 4:** Report the OpenRouter cost of one cold opening (the user reads it from
  OpenRouter's usage page) together with the findings.
