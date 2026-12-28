import { HttpError } from './api';
import type { Route } from './route';
import type { Conversation, ConversationSummary, PickData, PickedTopic, SceneCardData } from './types';

export type Resolved =
  | { kind: 'topic'; topic: PickedTopic; pick: PickData }
  | { kind: 'scene'; scene: SceneCardData; pick: PickData };

/** A pick's card data, or null when the server could not resolve it. */
export function resolvePick(c: Conversation, pick: PickData): Resolved | null {
  if (pick.ref.startsWith('t:')) {
    const id = Number(pick.ref.slice(2));
    const topic = c.topics.find((t) => t.id === id);
    return topic ? { kind: 'topic', topic, pick } : null;
  }
  const scene = c.scenes.find((s) => s.ref === pick.ref);
  return scene ? { kind: 'scene', scene, pick } : null;
}

/** What stands in for a picked release's actions, or null when it has them. */
export function pickNote(t: PickedTopic): string | null {
  return t.expired ? 'Search result expired, search again' : null;
}

/** The last turn needs a Retry: it is an error, or a user turn that never got a reply. */
export function lastFailed(c: Conversation): boolean {
  const last = c.turns.at(-1);
  return last != null && (last.error != null || last.role === 'user');
}

export function upsertSummary(list: ConversationSummary[], c: Conversation): ConversationSummary[] {
  const s: ConversationSummary = { id: c.id, title: c.title, kind: c.kind, updatedAt: c.updatedAt };
  return [s, ...list.filter((x) => x.id !== c.id)];
}

const sameRoute = (a: Route, b: Route) => a.view === b.view && (a.view !== 'assistant' || (b.view === 'assistant' && a.id === b.id));

/** A finished request may navigate or show its result only if the user is still where it started. */
export function shouldNavigate(start: Route, now: Route): boolean {
  return sameRoute(start, now);
}

/** What `open(routeId)` must do given the conversation on screen. */
export function openTarget(currentId: number | null, routeId: number | null): 'clear' | 'keep' | 'fetch' {
  if (routeId === null) return 'clear';
  return currentId === routeId ? 'keep' : 'fetch';
}

/**
 * A gateway gave up waiting while the turn runs on in the server: Cloudflare answers 524
 * after about 100 s, and a turn that searches a lot takes longer.
 */
export const wasCut = (e: unknown): boolean => e instanceof HttpError && (e.status === 524 || e.status === 504);

/** The conversation a cut request belongs to: the one it was sent to, else the new one. */
export function cutTarget(sentTo: number | null, known: number[], now: ConversationSummary[]): number | null {
  return sentTo ?? now.find((c) => c.kind === 'chat' && !known.includes(c.id))?.id ?? null;
}

/** The running turn has stored its reply or its error. */
export const turnEnded = (c: Conversation): boolean => c.turns.at(-1)?.role === 'assistant';
