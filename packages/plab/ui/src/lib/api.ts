import type {
  AddReply,
  AutotagReply,
  Conversation,
  ConversationSummary,
  Daily,
  DiscoverRow,
  GrabLogReply,
  Job,
  List,
  Section,
  WatchlistReply,
  SceneCardData,
  Votes,
  VotedReply,
  PlayedScene,
} from './types';

export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** A network failure (an expired session redirecting cross-origin, say) rejects with a TypeError. */
async function reach(f: () => Promise<Response>): Promise<Response> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof TypeError) throw new Error('plab not reachable — reload the page');
    throw e;
  }
}

/** Only plab's own plain-text errors are worth showing; a gateway answers with HTML. */
async function fail(r: Response): Promise<never> {
  const plain = r.headers.get('content-type')?.startsWith('text/plain');
  throw new HttpError((plain && (await r.text())) || `HTTP ${r.status}`, r.status);
}

async function getJson<T>(url: string): Promise<T> {
  const r = await reach(() => fetch(url));
  if (!r.ok) return fail(r);
  return (await r.json()) as T;
}

async function sendJson<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await reach(() =>
    fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  if (!r.ok) return fail(r);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export const fetchList = (section: Section) => getJson<List>(`/api/list?section=${section}`);
export const fetchSearch = (q: string) => getJson<List>(`/api/search?q=${encodeURIComponent(q)}`);
export const fetchGrabLog = () => getJson<GrabLogReply>('/api/grabs/all');
export const fetchJobs = () => getJson<{ now: number; jobs: Job[] }>('/api/jobs');
export const fetchImages = (id: number) => getJson<{ images: string[] }>(`/api/images/${id}`);
export const imgUrl = (key: string) => `/api/img/${key}`;
export const thumbUrl = (id: number) => `/api/thumb/${id}`;

export const fetchWatchlist = () => getJson<WatchlistReply>('/api/watchlist');
export const fetchWatchIds = async () => (await getJson<{ ids: string[] }>('/api/watchlist/ids')).ids;
/** Queue or unqueue scenes; resolves to every queued id after the change. */
export const postWatch = async (action: 'add' | 'remove', scenes: string[]) =>
  (await sendJson<{ ids: string[] }>(`/api/watchlist/${action}`, 'POST', { scenes })).ids;

/** Scenes really watched in the last two weeks, newest first. */
/** For you's library shelves: grabbed lately, more from a favourite, the archive. */
export const fetchDiscover = async () => (await getJson<{ rows: DiscoverRow[] }>('/api/discover')).rows;
export const fetchRecent = async () => (await getJson<{ scenes: SceneCardData[] }>('/api/recent')).scenes;
/** Stash's last plays, however short, newest first. */
export const fetchPlays = async () => (await getJson<{ scenes: PlayedScene[] }>('/api/plays')).scenes;
/** Every voted scene Stash still has, newest vote first. */
export const fetchAutotag = () => getJson<AutotagReply>('/api/autotag');
export const fetchVoted = () => getJson<VotedReply>('/api/votes/scenes');
export const fetchVotes = async () => (await getJson<{ votes: Votes }>('/api/votes')).votes;
/** Vote on scenes (0 clears); resolves to every vote after the change. */
export const postVotes = async (scenes: string[], vote: 1 | -1 | 0) =>
  (await sendJson<{ votes: Votes }>('/api/votes', 'POST', { scenes, vote })).votes;
/** Delete scenes and their files from Stash; plab never shows them again. Not a vote. */
export const deleteScenes = async (scenes: string[]) =>
  (await sendJson<{ ids: string[] }>('/api/scenes/delete', 'POST', { scenes })).ids;

/** Add or unqueue. A reply that is not JSON (a gateway's error page) asks for a reload. */
export async function postTopic(action: 'add' | 'unqueue', id: number): Promise<AddReply> {
  const r = await reach(() => fetch(`/api/${action}/${id}`, { method: 'POST' }));
  let j: AddReply;
  try {
    j = (await r.json()) as AddReply;
  } catch {
    throw new Error(`HTTP ${r.status} — reload the page`);
  }
  if (!j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

/** A call under /api/stream/: its JSON when ok, else an HttpError with its reason. */
export async function streamCall<T>(path: string, method = 'GET'): Promise<T> {
  const r = await fetch(`/api/stream/${path}`, { method });
  let j: { ok: boolean; error?: string } & T;
  try {
    j = await r.json();
  } catch {
    throw new HttpError(`HTTP ${r.status}`, r.status);
  }
  if (!j.ok) throw new HttpError(j.error ?? `HTTP ${r.status}`, r.status);
  return j;
}

const A = '/api/assistant';
export const fetchConversations = () => getJson<ConversationSummary[]>(`${A}/conversations`);
export const fetchConversation = (id: number) => getJson<Conversation>(`${A}/conversations/${id}`);
/** A message: its words, the cards it is about, and the page it was written on. */
export interface Message {
  text: string;
  refs: string[];
  page: string | null;
}
/** These answer as soon as the message is stored, with `running` set: the reply follows. */
export const postChat = (m: Message) => sendJson<Conversation>(`${A}/conversations`, 'POST', m);
export const postMessage = (id: number, m: Message) =>
  sendJson<Conversation>(`${A}/conversations/${id}/messages`, 'POST', m);
export const postRetry = (id: number) => sendJson<Conversation>(`${A}/conversations/${id}/retry`, 'POST');
export const deleteConversation = (id: number) => sendJson<void>(`${A}/conversations/${id}`, 'DELETE');
export const fetchDaily = () => getJson<Daily>(`${A}/daily`);
export const postDailyRefresh = () => sendJson<Daily>(`${A}/daily/refresh`, 'POST');

/** Add an O to a Stash scene, or take its latest away; resolves to its O count after. */
export const sceneO = async (id: string, up: boolean) =>
  (await sendJson<{ oCounter: number }>(`/api/scene/${id}/o`, up ? 'POST' : 'DELETE')).oCounter;
/** Rate a Stash scene 1..100, or clear it with null; resolves to its rating after. */
export const sceneRating = async (id: string, rating100: number | null) =>
  (await sendJson<{ rating100: number | null }>(`/api/scene/${id}/rating`, 'PUT', { rating100 })).rating100;
/** Record a play of a Stash scene. */
export const scenePlay = (id: string) => sendJson<{ playCount: number }>(`/api/scene/${id}/play`, 'POST');
