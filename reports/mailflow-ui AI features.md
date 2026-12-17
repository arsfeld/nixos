# AI features for mailflow-ui (webmail.arsfeld.one/next/)

Researched 2026-12-15.

## 1. Where /next/ stands today

The only AI feature is **Summarize**: a button on an open conversation (`SummaryCard.svelte`). It
streams a 2–4 sentence summary of the whole thread from `POST /api/ai/chat` with
`purpose: 'summarize'`. Requests go through MailFlow to OpenRouter, using
`deepseek/deepseek-v4.1-flash` (`mailflow.nix`), and each one is capped at 32,000 characters.

### What the MailFlow 4.6.1 backend already offers that /next/ doesn't use

I checked these in the running `mailflow-api` and `webmail` containers on galactica.

| Backend capability | How it is reached | Used by /next/? |
|---|---|---|
| Summarize | `/ai/chat`, purpose `summarize` | yes |
| Writing tools: Improve, Shorten, Fix grammar, Write draft | `/ai/chat`, purpose `compose` (classic `ComposeModal`) | **no** |
| Reply with AI, with an optional instruction | `/ai/chat`, purpose `reply` (needs both the compose and summarize switches) | **no** |
| Built-in message actions: Translate to English, Action items, Reformat & summarize | `/ai/chat`, purpose `summarize`, using fixed prompts in the classic `store-*.js` | **no** |
| AI-classify one message into the 5 categories | `POST /api/categories/ai-classify/:messageId` | **no** (the Categorize menu sets a category by hand only) |
| GTD "gist": a one-line AI summary of waiting threads | gtd plugin | no (/next/ has no GTD view) |
| `/ai/status` feature switches | `features.compose`, `features.summarize` | partly: /next/ reads `summarize` only |

The backend has **no** embeddings or semantic search, no inbox briefing or priority scoring, no
follow-up tracking, and no AI rules written in plain English.

## 2. What other platforms offer (late 2026)

✓ = offered, ~ = partial or paid tier, – = not offered or not found.

| Feature | Gmail (Gemini) | Outlook Copilot | Apple Mail | Superhuman | Shortwave | Notion Mail | Inbox Zero (OSS) | MailFlow classic | /next/ |
|---|---|---|---|---|---|---|---|---|---|
| Thread summary | ✓ (free since Jan 2026) | ✓ | ✓ (shown under unread mail) | ✓ (automatic) | ✓ (automatic) | ✓ (top of long threads) | – | ✓ | ✓ (on demand) |
| Short smart replies | ✓ | ✓ | ✓ | ✓ (Instant Reply) | ✓ | ✓ | – | – | – |
| Full reply draft | ✓ Help Me Write | ✓ | ✓ | ✓ + Auto Drafts | ✓ | ✓ | ✓ pre-drafted, in your tone | ✓ Reply with AI | – |
| Rewrite / proofread / tone | ~ (advanced proofreading is paid) | ✓ coaching | ✓ Writing Tools | ✓ | ✓ | ✓ | – | ✓ | – |
| Translate | ✓ | ✓ | ✓ | ✓ | ✓ | – | – | ✓ (to English) | – |
| Ask your inbox (Q&A over mail) | ~ AI Overviews (search answers are paid) | ✓ | – | ✓ Ask AI | ✓ (its flagship) | ✓ | – | – | – |
| Priority / briefing view | ~ AI Inbox (trusted testers) | ✓ triage | ✓ Priority Messages | ✓ | ✓ bundles | – | – | – | – |
| Auto-categorize | ✓ (tabs, not LLM) | ✓ Focused | ✓ categories | ✓ splits | ✓ | ✓ AI-suggested labels | ✓ | ✓ (rules, plus AI on request) | categories, set by hand |
| Plain-English rules | – | – | – | ~ | ✓ | ✓ | ✓ | – | – |
| Follow-up tracking | ~ nudges | – | ~ follow-up suggestions | ✓ reminders | – | – | ✓ | – | – |
| Action items / to-dos | ~ AI Inbox | ✓ | – | ✓ | ✓ | – | – | ✓ | – |

Where these features have converged:

- **Summaries are table stakes.** The leaders show them automatically, either above long threads or under unread mail, rather than behind a button.
- **Reply help comes in two sizes:** one-tap short replies, and a full draft guided by a one-line instruction. Superhuman and Inbox Zero go further and write drafts before you ask, in your voice, learned from your sent mail.
- **Ask your inbox is the main differentiator** (Shortwave, Superhuman, Outlook): questions answered with a search plus an LLM, with sources cited.
- **Triage is moving from tabs toward a briefing** of priorities and to-dos (Gmail AI Inbox, Apple Priority Messages).
- **Privacy is the counter-trend.** Apple runs most of this on the device, and Proton Scribe runs it on Proton's servers. In this setup the provider is OpenRouter, so a summary of a thread sends its contents to a third party. That already happens with Summarize today.

## 3. Candidates for /next/, ranked by cost

### Tier 1: frontend only, the backend already does it

1. **AI in the composer.** Add Improve, Shorten and Fix grammar on the selection or the whole body (`purpose: compose`), with a diff or preview and Apply. This brings /next/ level with Apple's Writing Tools and Gmail's proofreading.
2. **Reply with AI.** Add an instruction box in the reply composer ("decline politely", "say yes to Tuesday") that drafts from the thread (`purpose: reply`). This is the single most-used AI email feature across platforms.
3. **More actions on the summary card.** Add Action items and Translate beside Summarize, reusing MailFlow's own prompts verbatim, as Summarize already does.
4. **"Ask AI" in the Categorize menu.** Call `ai-classify` for a message whose rule-based category is wrong. It is one request, and it saves the result.

### Tier 2: frontend orchestration, no backend change

5. **Automatic summary for long threads.** Summarize on open when a thread has at least N messages or a lot of text, and cache the result per conversation in memory. Cost is the reason to gate it.
6. **Quick-reply chips.** Generate three short replies on demand ("Suggest replies"), not on every open. A click puts one in the composer.
7. **Ask your inbox, simple version.** Have the LLM turn the question into one to three `/search` queries, fetch the top ~10 bodies, and answer while citing the messages, which become clickable links. This fits within the 32k cap, and keyword search gets surprisingly far with one rewrite step.

### Tier 3: needs a backend or a new service (a MailFlow plugin or a sidecar on galactica)

8. **Daily briefing / priority view**: a scheduled job scores new Primary mail and writes a digest, a "Today" pseudo-folder, or a push through ntfy.
9. **Follow-up tracking**: list mail you sent that got no reply within N days. Most of it is SQL over sent and received mail, with the LLM used only to judge "expects a reply?".
10. **Semantic search**: embeddings in pgvector on galactica's PostgreSQL. This is what makes Ask your inbox good rather than adequate.
11. **Plain-English rules and drafts in your voice**: the most work, and the most overlap with what Inbox Zero already does.

### Probably skip

- **Auto-drafting a reply to every incoming mail.** It costs money on every message, and it is noisy for a personal inbox.
- **Agentic actions** (sending or archiving without asking). That is the same risk discussed for the creature in CLAUDE.md, and an email body is a prompt-injection vector.

## 4. Things to decide

- **Provider and privacy:** keep OpenRouter + DeepSeek flash for everything, or route features that send mail content to a local model.
- **Cost posture:** on demand only, or automatic for summaries and the briefing.
- **Tier 3 home:** a MailFlow plugin (its plugin API exists: `src/plugins/`, gtd is the example) or our own service beside it.

## Sources

- [Gmail is entering the Gemini era (Google)](https://blog.google/products-and-platforms/products/gmail/gmail-is-entering-the-gemini-era/)
- [Fortune: Gmail AI Inbox](https://fortune.com/2026/01/08/google-ai-inbox-gmail-gemini-3-integration-email-new-view-features/)
- [Android Authority: Gmail AI Inbox to-dos](https://www.androidauthority.com/gmail-ai-inbox-to-dos-prioritize-emails-3630919/)
- [Copilot in Outlook FAQ (Microsoft)](https://support.microsoft.com/outlook/frequently-asked-questions-about-copilot-in-outlook)
- [Triage email with Copilot in Outlook](https://support.microsoft.com/en-us/topic/8fdf0f5c-d7b4-445b-9e02-3db9566de762)
- [Notebookcheck: which AI reads your email](https://www.notebookcheck.net/Gmail-Outlook-Apple-Mail-Which-AI-reads-your-email.1462798.0.html)
- [Canary Mail: best AI email assistants 2026](https://canarymail.io/blog/ai-in-email-marketing/)
- [Zapier: Shortwave vs Superhuman](https://zapier.com/blog/shortwave-vs-superhuman)
- [Superhuman: best AI email assistants 2026](https://blog.superhuman.com/best-ai-email-assistant/)
- [Asian Efficiency: Superhuman vs Shortwave (2026-07)](https://www.asianefficiency.com/email-management/superhuman-vs-shortwave/)
- [TechCrunch: Notion Mail](https://techcrunch.com/2025/04/15/notion-releases-its-ai-driven-email-inbox)
- [Fast Company: Notion Mail](https://fastcompany.com/91316354/notion-mail-lets-you-build-the-inbox-you-actually-want)
- [Inbox Zero (GitHub)](https://github.com/elie222/inbox-zero)

Caveats: the Superhuman, Shortwave and Notion Mail rows come from secondary or vendor sources, and
Notion's coverage dates from its 2025 launch. Proton Scribe's 2026 features weren't confirmed.
