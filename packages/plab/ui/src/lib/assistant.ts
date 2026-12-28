import type { Filters } from './filters';
import type { Attached, Conversation, ConversationSummary, PickData, PickedTopic, SceneCardData } from './types';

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
  if (c.running) return false;
  const last = c.turns.at(-1);
  return last != null && (last.error != null || last.role === 'user');
}

export function upsertSummary(list: ConversationSummary[], c: Conversation): ConversationSummary[] {
  const s: ConversationSummary = { id: c.id, title: c.title, kind: c.kind, updatedAt: c.updatedAt };
  return [s, ...list.filter((x) => x.id !== c.id)];
}

/** What `open(id)` must do given the conversation on screen. */
export function openTarget(currentId: number | null, id: number | null): 'clear' | 'keep' | 'fetch' {
  if (id === null) return 'clear';
  return currentId === id ? 'keep' : 'fetch';
}

/** Attach a card once, up to what the server takes; a full list keeps what it has. */
export const MAX_ATTACHED = 8;
export function attach(list: Attached[], a: Attached): Attached[] {
  return list.length >= MAX_ATTACHED || list.some((x) => x.ref === a.ref) ? list : [...list, a];
}

/** The page and the filters on it, as the assistant is told them. */
export function pageContext(page: string, f: Filters | null): string {
  if (!f) return page;
  const on = [f.f, f.cat, f.studio, f.q, f.prod, ...f.tags].filter(Boolean);
  return on.length ? `${page}, filtered by ${on.join(', ')}` : page;
}
