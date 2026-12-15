// Today's triage, as pure functions: which conversations to judge, the prompts, the lenient
// reading of the model's answer, and the order Today shows. No I/O here; today.svelte.ts runs it.
// Design: docs/superpowers/specs/2026-12-15-mailflow-ui-today-design.md

import { AI_MESSAGE_MAX } from './api';
import type { Conversation } from './messages.svelte';

export type Needs = 'reply' | 'todo' | 'deadline' | 'none';

// `latestId` is the conversation's latest message when judged: a newer message makes the verdict
// stale. `done` is the latest message id the user marked Done at.
export interface Verdict {
  key: string;
  latestId: string;
  needs: Needs;
  reason: string;
  due?: string;
  judgedAt: number;
  done?: string;
}

export interface Candidate {
  key: string;
  latestId: string;
  subject: string;
  from: string;
  date: string;
  body: string;
  earlier: string[];
}

export const WINDOW_DAYS = 7;
export const MAX_JUDGED = 50;
export const BATCH = 10;
export const BODY_CHARS = 1500;
export const REASON_CHARS = 80;
export const EARLIER = 3;
export const TIMEZONE = 'America/Toronto';

const DAY = 86_400_000;
const ORDER: Needs[] = ['reply', 'todo', 'deadline'];
const newest = (a: Conversation, b: Conversation) => Date.parse(b.latest.date) - Date.parse(a.latest.date);

export function inWindow(convs: Conversation[], now: number): Conversation[] {
  return convs.filter((c) => now - Date.parse(c.latest.date) <= WINDOW_DAYS * DAY);
}

// The verdict for the conversation as it stands, or undefined if none or stale.
function current(c: Conversation, verdicts: Map<string, Verdict>): Verdict | undefined {
  const v = verdicts.get(c.key);
  return v && v.latestId === c.latest.id ? v : undefined;
}

export function pending(convs: Conversation[], verdicts: Map<string, Verdict>): Conversation[] {
  return convs
    .filter((c) => !current(c, verdicts) && verdicts.get(c.key)?.done !== c.latest.id)
    .sort(newest)
    .slice(0, MAX_JUDGED);
}

export function needsOf(c: Conversation, verdicts: Map<string, Verdict>): Needs {
  const v = current(c, verdicts);
  return !v || v.done === c.latest.id ? 'none' : v.needs;
}

export function arrange(convs: Conversation[], verdicts: Map<string, Verdict>): Conversation[] {
  const out: Conversation[] = [];
  for (const needs of ORDER) {
    const group = convs.filter((c) => needsOf(c, verdicts) === needs);
    if (needs === 'deadline') group.sort((a, b) => (verdicts.get(a.key)!.due ?? '').localeCompare(verdicts.get(b.key)!.due ?? ''));
    else group.sort(newest);
    out.push(...group);
  }
  return out;
}

const BUCKETS = `Buckets:
- reply: someone is waiting for the user's answer.
- todo: the user must do something other than answer (pay, sign, book, review).
- deadline: a todo with a date; give "due" as YYYY-MM-DD.
- none: newsletters, receipts, notifications, FYI, anything that needs nothing.`;

function render(c: Candidate): string {
  const earlier = c.earlier.length ? `Earlier:\n${c.earlier.map((e) => `- ${e}`).join('\n')}\n` : '';
  return `### ${c.key}\nFrom: ${c.from}\nDate: ${c.date}\nSubject: ${c.subject}\n${earlier}\n${c.body.slice(0, BODY_CHARS)}`;
}

export function verdictPrompt(cands: Candidate[], today: string): string {
  return `You triage email for one person. Today is ${today} (${TIMEZONE}). For each conversation below, decide what it needs from them.

${BUCKETS}

Answer with one JSON object per line and nothing else, one line per conversation:
{"key":"<the id after ###>","needs":"reply|todo|deadline|none","reason":"<why, at most ${REASON_CHARS} characters>","due":"YYYY-MM-DD"}

${cands.map(render).join('\n\n')}`;
}

export function batches(cands: Candidate[], today: string): Candidate[][] {
  const out: Candidate[][] = [];
  const fit = (b: Candidate[]) => {
    if (b.length > 1 && verdictPrompt(b, today).length > AI_MESSAGE_MAX) {
      const half = Math.ceil(b.length / 2);
      fit(b.slice(0, half));
      fit(b.slice(half));
    } else out.push(b);
  };
  for (let i = 0; i < cands.length; i += BATCH) fit(cands.slice(i, i + BATCH));
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NEEDS = new Set<string>(['reply', 'todo', 'deadline', 'none']);

// Each top-level {...} in the answer, braces inside strings skipped: one object per line, several
// on a line, a JSON array, a pretty-printed object, or any of these inside a fence or prose.
function objects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      if (depth > 0) inString = true;
    } else if (ch === '{') {
      if (depth++ === 0) start = i;
    } else if (ch === '}' && depth > 0 && --depth === 0) {
      out.push(text.slice(start, i + 1));
    }
  }
  return out;
}

// Anything that is not a verdict for a key asked about is ignored, so fences and chatter around
// the answer do no harm.
export function parseVerdicts(text: string, keys: Set<string>): Array<Pick<Verdict, 'key' | 'needs' | 'reason' | 'due'>> {
  const out: Array<Pick<Verdict, 'key' | 'needs' | 'reason' | 'due'>> = [];
  for (const span of objects(text)) {
    let o: unknown;
    try {
      o = JSON.parse(span);
    } catch {
      continue;
    }
    if (!o || typeof o !== 'object') continue;
    const r = o as Record<string, unknown>;
    if (typeof r.key !== 'string' || !keys.has(r.key)) continue;
    let needs: Needs = typeof r.needs === 'string' && NEEDS.has(r.needs) ? (r.needs as Needs) : 'none';
    const reason = typeof r.reason === 'string' ? r.reason.trim().slice(0, REASON_CHARS) : '';
    const due = typeof r.due === 'string' && DATE.test(r.due) && !Number.isNaN(Date.parse(r.due)) ? r.due : undefined;
    if (needs === 'deadline' && !due) needs = 'todo';
    out.push(needs === 'deadline' ? { key: r.key, needs, reason, due } : { key: r.key, needs, reason });
  }
  return out;
}

export function briefingPrompt(items: Array<{ conv: Conversation; v: Verdict }>, today: string): string {
  const lines = items.map(({ conv, v }) =>
    `- ${v.needs}${v.due ? ` (due ${v.due})` : ''}: ${conv.latest.from_name || conv.latest.from_email}, "${conv.latest.subject ?? ''}": ${v.reason}`);
  return `Today is ${today} (${TIMEZONE}). Write a two or three sentence briefing, in plain prose with no list or heading, of what needs this person: who is waiting on them, what is due, and the earliest date. Address them as "you".

${lines.join('\n')}`;
}

export function itemSetKey(items: Array<{ key: string; latestId: string }>): string {
  return items.map((i) => `${i.key}@${i.latestId}`).sort().join('\n');
}
