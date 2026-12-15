# MailFlow UI: categories and filtering

Date: 2026-12-15. Status: approved in conversation, awaiting spec review.
Builds on `2026-12-15-mailflow-ui-design.md`, which left categories out of scope.

## Why

The unified inbox holds about 94k messages, 43k of them unread, and most are not mail to
read: measured on 2026-12-15, MailFlow had already classified the Inbox as newsletter 39k
(24k unread), primary or unset 36k (13k), automated 18k (7k), promotion about 200, social 0.
The UI shows them as one list.

**Success:** opening the inbox shows the mail that matters (Primary), the rest is one tap
away and counted, and a misfiled sender can be fixed for good in two keystrokes, so the
sorting improves with use. The calm native-client look stays.

## Scope

In: category tabs on Inbox views, an Unread-only filter, moving conversations between
categories (once, or always for a sender or domain).

Out: starred and attachment filters (search already has `is:starred` and `has:attachment`,
and MailFlow cannot combine them with a category), sort options, user-defined tags, editing
or listing rules (MailFlow's UI does that), AI classification, list sources for the
categorizer.

Nothing changes in MailFlow or in its NixOS module. Everything below uses MailFlow's
existing API.

## MailFlow's model, as this UI uses it

- Five categories: `primary`, `newsletter`, `promotion`, `automated`, `social`. A message's
  `category` is set at ingest by MailFlow's categorizer and its rules. `NULL` means Primary.
- Categories exist only for Inbox mail (`folder = 'INBOX'`), in one account or in All
  Inboxes.
- `GET /api/mail/messages?category=<c>` lists one category; `primary` matches `NULL` or
  `primary`. `unreadOnly=true` filters unread mail, in any folder. Both are applied in SQL,
  so paging and `total` stay correct.
- `GET /api/mail/category-counts[?accountId=]` returns `{counts, totals}`, unread and total
  per category of the Inbox, with `NULL` counted as `primary`.
- `PATCH /api/mail/messages/:id/category` `{category}` sets one message.
- `POST /api/rules/sender-category` `{messageId, scope: 'sender'|'domain', category}` saves
  (or updates) an all-account MailFlow rule, From equals the address or ends with
  `@domain`, then `set_category`, and re-sorts that sender's existing Inbox mail. It returns
  `{ok, ruleId, created, scope, value, category, updated}`, where `updated` is the number of
  messages it moved. A domain rule leaves alone senders that have their own rule. A message
  with no usable sender gets 422.

## Behaviour

### Tabs

While an Inbox is open (All Inboxes, or one account's Inbox) and no search is active, a
segmented control sits at the top of the list: Primary, Newsletters, Automated, Promotions,
Social, in that order, each with its unread count.

- Counts come from `/category-counts`, scoped to the open account. A tab whose `totals` is
  0 is hidden; Primary always shows.
- Opening an Inbox selects Primary. Switching tabs clears the selection and reloads
  the list with `category`.
- Other folders and search results have no tabs: search spans every category.

### Unread only

A toggle beside the tabs (in other folders it stands alone at the top of the list) sends
`unreadOnly=true`. It stays on across tabs and folders until turned off, and is hidden
during a search, where `is:unread` does the same.

A conversation that becomes read while the toggle is on stays in the list until the next
refresh, so it does not vanish under the cursor.

### Categorize

A toolbar button and the `c` key open a menu with one section for each category other than
the current tab's:

- **This conversation**: `PATCH` each message of the selected conversations. Works on a
  multi-selection.
- **Always from sender@x.com** and **Always from @x.com**: `POST /rules/sender-category`
  with the latest message of the selection. Offered only when every selected conversation's
  latest message has the same sender address. The domain option is not offered for freemail
  domains (gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, yahoo.com,
  icloud.com, me.com, proton.me, protonmail.com, fastmail.com, gmx.com): a rule there would
  file personal mail with bulk mail.

Feedback:

- The moved conversations leave the current tab at once and the tab counts are refetched.
- A conversation move shows "Moved to Newsletters" with **Undo**, which restores the rows and
  PATCHes each message back to its own previous category (from the row's `category`).
- A sender or domain move shows "Newsletters: always from @x.com, 312 moved. Edit rules in
  MailFlow." with no Undo: MailFlow keeps no record of the backlog's previous categories, so
  it cannot be reversed from here. The list is refetched after the call, since other
  conversations from that sender may have moved too.
- A refusal rolls the rows back and shows MailFlow's error, as triage does.

### Unchanged

The sidebar's Inbox counts stay the unread count of all Inbox mail, every category included.
Live updates already refresh counts on a debounce; the category counts join that refresh.

## Code

- `src/lib/api.ts` (still the only code that knows MailFlow's endpoints):
  `messages()` gains `category` and `unreadOnly`; new `categoryCounts(accountId?)`,
  `setCategory(id, category)`, `senderCategory(messageId, scope, category)`.
- `src/lib/types.ts`: `Category` union, `category: Category | null` on `Message`,
  `CategoryCounts`.
- `src/lib/categories.ts` (new, pure): order and labels, `visibleTabs(counts)`, the freemail
  list, `senderChoices(conversations)` returning the address and, unless freemail, the
  domain, or nothing for mixed senders.
- `src/lib/messages.svelte.ts`: `category` and `unreadOnly` state, sent on `refresh` and
  `loadMore`; `open()` resets the category to Primary for an Inbox and to none elsewhere;
  `recategorize(keys, category)` (optimistic take, PATCH each, Undo, rollback) and
  `recategorizeSender(key, scope, category)` (take, call, refetch).
- `src/lib/mailboxes.svelte.ts`: `categoryCounts` beside `counts`, fetched by
  `refreshCounts()` for the open account's scope.
- UI: new `components/CategoryTabs.svelte` (tabs and the Unread toggle) above the list in
  `MessageList.svelte`; a Categorize button and menu in `Toolbar.svelte`; `c` →
  `categorize` in `lib/keys.ts`.
- `src/mock.ts`: categories on the fixture rows and the three new endpoints, so
  `VITE_MOCK=1` and `scripts/shots.mjs` show the feature.

## Testing

vitest, gating galactica's build as today:

- `api`: query strings for `category` and `unreadOnly`; parsing of category counts and the
  sender-category response, against fixtures recorded from MailFlow's routes.
- `categories`: tab visibility, the freemail guard, sender choices for single, matching and
  mixed selections.
- `messages`: a move takes rows out; Undo restores them and PATCHes each back to its previous
  category; a refusal rolls back; a sender move refetches; `open()` resets the category.
- `keys`: `c`.

Then Playwright screenshots of the mock at desktop and phone widths for review, and a manual
pass on `https://webmail.arsfeld.one/next/` after `just deploy galactica`.
