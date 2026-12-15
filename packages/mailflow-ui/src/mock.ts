// VITE_MOCK=1 only (scripts/shots.mjs, local previews): answers /api from the test fixtures
// plus some sample mail, and stands in for the websocket. Never part of a production build:
// main.ts imports it behind import.meta.env.VITE_MOCK, which Vite replaces at build time.
import accounts from '../tests/fixtures/accounts.json';
import folders from '../tests/fixtures/folders.json';
import me from '../tests/fixtures/me.json';
import unified from '../tests/fixtures/messages-unified.json';
import thread from '../tests/fixtures/thread.json';
import body from '../tests/fixtures/body.json';
import aiStatus from '../tests/fixtures/ai-status.json';
import detail from '../tests/fixtures/message-detail.json';
import type { Category, Message } from './lib/types';

const [A1, A2] = accounts.map((a) => a.id);
const base = unified.messages[0] as Message;
const sample: [string, string, string, string, string, boolean, boolean, string][] = [
  // account, from, email, subject, snippet, read, attachment, hours ago
  [A2, 'Iris Gomez', 'iris@work.example', 'Three new contributors joined this week', 'Contributor update with three intros, timezone coverage and who to pair with', true, false, '5'],
  [A1, 'Elena Morris', 'elena@example.com', 'Client notes from the onboarding call', 'Detailed notes from the call, including the open questions on billing', true, false, '9'],
  [A2, 'Milo Reed', 'milo@work.example', 'Draft release notes for 0.5.0', 'First pass at release notes with a clean summary of what changed', false, false, '13'],
  [A1, 'Sofia Bennett', 'sofia@example.com', 'April garden club photos', 'A few favourite photos from the community garden cleanup', true, true, '26'],
  [A2, 'Sam Ortega', 'sam@work.example', 'A few notes on the roadmap draft', 'Three concise comments on sequencing, beta access and the pricing page', true, false, '30'],
  [A1, 'Tara Singh', 'tara@example.com', 'New accent palette options', 'Three accent palette directions with screenshots and notes on contrast', true, true, '50'],
  [A2, 'Hilo', 'noreply@hilo.example', 'Your weekly energy report', 'You used 12% less energy than last week. See where it went', true, false, '70'],
  [A1, 'Marcus Webb', 'marcus@example.com', 'Dinner Saturday?', 'We are thinking 7pm at the new place on Bernard, does that work for you two', true, false, '95'],
  [A1, 'The Weekly Byte', 'news@byte.example', 'Rust 2027 edition, a new SQLite release and more', 'This week: the edition plan, what changed in SQLite, and three long reads', false, false, '3'],
  [A2, 'Northwind Cloud', 'billing@northwind.example', 'Your December invoice is ready', 'Invoice NW-20931 for $42.00 is available in your account', false, true, '7'],
  [A1, 'Garden Supply Co.', 'deals@garden.example', 'Winter sale: 30% off seeds', 'Plan next season now. Every seed packet is 30% off until Sunday', false, false, '20'],
  [A1, 'Field Notes', 'letters@fieldnotes.example', 'On walking in the cold', 'A short essay on winter walks, plus two reader letters', true, false, '40'],
];
// Each mock sender's category (the rest are Primary), so the tabs have something to show.
const CATEGORY: Record<string, Category> = {
  'noreply@hilo.example': 'automated',
  'news@byte.example': 'newsletter',
  'billing@northwind.example': 'automated',
  'deals@garden.example': 'promotion',
  'letters@fieldnotes.example': 'newsletter',
};
const now = Date.now();
const extra: Message[] = sample.map(([acc, from, email, subject, snippet, read, att, hours], i) => ({
  ...base,
  id: `bbbbbbbb-0000-4000-8000-${String(i).padStart(12, '0')}`,
  account_id: acc,
  account_name: acc === A1 ? 'Personal' : 'Work',
  account_color: acc === A1 ? '#ff6b6b' : '#4d96ff',
  thread_id: null,
  subject,
  from_name: from,
  from_email: email,
  snippet,
  is_read: read,
  is_starred: false,
  has_attachments: att,
  date: new Date(now - Number(hours) * 3600_000).toISOString(),
  category: CATEGORY[email] ?? null,
}));
// Recent dates for the fixture rows too, so the list reads like today's mail.
const recent = (ms: Message[]) => ms.map((m, i) => ({ ...m, date: new Date(now - (i * 47 + 12) * 60_000).toISOString() }));
let draftUid = 100;
let rows: Message[] = [...recent(unified.messages as Message[]), ...extra];

const richBody = {
  ...body,
  html: `<p>Hi Alex,</p><p>Count me in for the weekend. I mapped out the drive: about two and a half hours if we leave before nine, with a stop in Saint-Sauveur for coffee.</p>
<p>A few things we still need to decide:</p><ul><li>Who brings the kayaks (I can fit one on the roof)</li><li>Groceries for Saturday dinner. I am happy to cook</li><li>Whether Noah's friends are joining Sunday</li></ul>
<p>The map is attached. The cabin's check-in is at 4pm, and the code arrives the morning of.</p><p>Priya</p>
<blockquote>On Sunday, Noah Kim wrote:<br>Itinerary ideas, grocery list, and a weather note for the weekend.</blockquote>`,
};

// Today's model: verdicts by subject, one line per conversation of the prompt.
const due = new Date(now + 3 * 86_400_000).toISOString().slice(0, 10);
const VERDICTS: [string, string][] = [
  ['cabin', '"needs":"reply","reason":"Asks who brings the kayaks and about Saturday groceries"'],
  ['Dinner Saturday', '"needs":"reply","reason":"Asks whether 7pm Saturday works for you two"'],
  ['release notes', '"needs":"todo","reason":"Wants your review of the 0.5.0 release notes"'],
  ['Client notes', `"needs":"deadline","reason":"Billing questions to answer before the follow-up","due":"${due}"`],
];
function mockVerdicts(prompt: string) {
  return prompt.split('\n### ').slice(1).map((block) => {
    const key = block.split('\n')[0];
    const subject = /^Subject: (.*)$/m.exec(block)?.[1] ?? '';
    const v = VERDICTS.find(([s]) => subject.includes(s))?.[1] ?? '"needs":"none","reason":"Nothing to do"';
    return `{"key":"${key}",${v}}`;
  }).join('\n');
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

function sse(text: string) {
  const enc = new TextEncoder();
  const words = text.split(/(?<= )/);
  return new Response(new ReadableStream({
    async start(c) {
      for (const w of words) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n`));
        await new Promise((r) => setTimeout(r, 15));
      }
      c.enqueue(enc.encode('data: [DONE]\n'));
      c.close();
    },
  }));
}

export function installMock() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
    const path = url.pathname.slice(4);
    const ids: string[] = init?.body ? JSON.parse(init.body as string).ids ?? [] : [];
    if (path === '/auth/me') return json(me);
    if (path === '/ai/status') return json(aiStatus);
    if (path === '/accounts') return json(accounts);
    if (/^\/accounts\/[^/]+\/folders$/.test(path)) return json(folders.map((f) => ({ ...f, account_id: path.split('/')[2], id: f.id + path.split('/')[2] })));
    if (path === '/mail/unread-counts') {
      const byAccount: Record<string, number> = {};
      for (const m of rows) if (!m.is_read) byAccount[m.account_id] = (byAccount[m.account_id] ?? 0) + 1;
      return json({ total: Object.values(byAccount).reduce((a, b) => a + b, 0), byAccount });
    }
    if (path === '/mail/messages') {
      const acc = url.searchParams.get('accountId');
      const cat = url.searchParams.get('category');
      const unread = url.searchParams.get('unreadOnly') === 'true';
      const ms = rows.filter((m) => (!acc || m.account_id === acc) && (!cat || (m.category ?? 'primary') === cat) && (!unread || !m.is_read));
      return json({ messages: ms, total: ms.length });
    }
    if (path === '/mail/category-counts') {
      const acc = url.searchParams.get('accountId');
      const counts: Record<string, number> = {};
      const totals: Record<string, number> = {};
      for (const m of rows.filter((r) => !acc || r.account_id === acc)) {
        const c = m.category ?? 'primary';
        totals[c] = (totals[c] ?? 0) + 1;
        if (!m.is_read) counts[c] = (counts[c] ?? 0) + 1;
      }
      return json({ counts, totals });
    }
    if (/^\/mail\/messages\/[^/]+\/category$/.test(path)) {
      const id = path.split('/')[3];
      const { category } = JSON.parse(init!.body as string);
      rows = rows.map((m) => (m.id === id ? { ...m, category } : m));
      return json({ ok: true, category });
    }
    if (path === '/rules/sender-category') {
      const { messageId, scope, category } = JSON.parse(init!.body as string);
      const email = (rows.find((m) => m.id === messageId)?.from_email ?? '').toLowerCase();
      const value = scope === 'sender' ? email : email.slice(email.lastIndexOf('@'));
      const hit = (m: Message) => (scope === 'sender' ? (m.from_email ?? '').toLowerCase() === value : (m.from_email ?? '').toLowerCase().endsWith(value));
      const updated = rows.filter(hit).length;
      rows = rows.map((m) => (hit(m) ? { ...m, category } : m));
      return json({ ok: true, ruleId: 'mock-rule', created: true, scope, value, category, updated });
    }
    if (path === '/mail/thread') {
      const t = url.searchParams.get('id');
      if (t !== 't-cabin') return json({ messages: rows.filter((m) => m.thread_id === t) });
      // The thread's dates follow the list rows; the reply from Sent is an hour before them.
      const dated = (thread.messages as Message[]).map((m) => {
        const row = rows.find((r) => r.id === m.id);
        return { ...m, date: row ? row.date : new Date(now - 3 * 3600_000).toISOString() };
      });
      return json({ messages: dated });
    }
    if (/\/body$/.test(path)) return json(path.includes('0002') ? richBody : body);
    if (path === '/search') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      return json({ messages: rows.filter((m) => `${m.subject} ${m.from_name} ${m.snippet}`.toLowerCase().includes(q)) });
    }
    if (path === '/ai/chat') {
      const content: string = JSON.parse(init!.body as string).messages[0].content;
      if (content.includes('\n### ')) return sse(mockVerdicts(content));
      if (content.startsWith('Today is')) return sse('Priya and Marcus are both waiting on you: the cabin plans and Saturday dinner. Elena\'s billing questions need an answer by Friday, and the 0.5.0 release notes are ready for your review.');
    }
    if (path === '/ai/chat') return sse('Priya is in for the cabin weekend and attached a map of the drive (about 2.5 hours, leaving before 9). Still to decide: who brings kayaks, Saturday groceries (she offers to cook), and whether Noah\'s friends join Sunday. Check-in is at 4pm.');
    if (path === '/mail/messages/bulk-read' || path === '/mail/messages/bulk-star') {
      const { read, starred } = JSON.parse(init!.body as string);
      rows = rows.map((m) => (ids.includes(m.id) ? { ...m, ...(read !== undefined ? { is_read: read } : {}), ...(starred !== undefined ? { is_starred: starred } : {}) } : m));
      return json({ ok: true, updated: ids });
    }
    if (path === '/mail/messages/bulk-archive') { rows = rows.filter((m) => !ids.includes(m.id)); return json({ ok: true, archived: ids, noArchiveFolder: [] }); }
    if (path === '/mail/messages/bulk-delete') { rows = rows.filter((m) => !ids.includes(m.id)); return json({ ok: true, deleted: ids }); }
    if (path === '/mail/messages/bulk-move') { rows = rows.filter((m) => !ids.includes(m.id)); return json({ ok: true, moved: ids }); }
    if (/\/snooze$/.test(path)) return json({ ok: true, until: new Date().toISOString() });
    // Compose: aliases, contacts, message detail for reply/forward, drafts and a held send.
    if (/^\/accounts\/[^/]+\/aliases$/.test(path)) return json([]);
    if (path === '/search/contacts') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const all = [['Noah Kim', 'noah@example.com'], ['Priya Shah', 'priya@work.example'], ['Iris Gomez', 'iris@work.example'], ['Marcus Webb', 'marcus@example.com']];
      return json({ contacts: all.filter(([n, e]) => `${n} ${e}`.toLowerCase().includes(q)).map(([name, email]) => ({ name, email })) });
    }
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/mail\/messages\/([^/]+)\/bcc$/))) return json({ bcc: [] });
    if ((m = path.match(/^\/mail\/messages\/([^/]+)\/reply-draft$/))) return json({ draft: null });
    if ((m = path.match(/^\/mail\/messages\/([^/]+)$/))) {
      const row = rows.find((r) => r.id === m![1]) ?? (thread.messages as Message[]).find((r) => r.id === m![1]);
      return row ? json({ ...detail, ...row }) : json({ error: 'not found' }, 404);
    }
    if (path === '/mail/draft' && init?.method === 'POST') return json({ uid: draftUid++, folder: 'Drafts' });
    if (/^\/mail\/draft\/\d+$/.test(path)) return new Response(null, { status: 204 });
    if (path === '/mail/send') return json({ ok: true, pending: true, pendingId: 'mock-send', sendAt: new Date(now + 10_000).toISOString(), remainingMs: 10000 }, 202);
    if (path === '/mail/send/mock-send/cancel') return json({ cancelled: true });
    if (path === '/mail/send/mock-send') return json({ status: 'sent' });
    return json({ error: `mock: no route for ${path}` }, 404);
  };
  // No server to talk to: a socket that opens and stays quiet.
  window.WebSocket = class {
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onmessage: (() => void) | null = null;
    constructor() {
      setTimeout(() => this.onopen?.(), 0);
    }
    close() {}
  } as unknown as typeof WebSocket;
}
