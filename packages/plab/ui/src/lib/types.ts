// The server's JSON, as packages/plab/src/api.rs and events.rs shape it (their tests pin
// these shapes). The jobs entry keeps the jobs spec's snake_case keys.

export type Section = 'video' | 'indexers' | 'albums' | 'games';
export type TopicState = '' | 'queued' | 'added';

export type Status =
  | { kind: 'queued' }
  | { kind: 'downloading'; percent: number }
  | { kind: 'added' }
  | { kind: 'inStash'; link: string | null; scenes: string[] }
  | { kind: 'identified'; label: string; more: number; guess: boolean; link: string | null; scenes: string[] }
  | { kind: 'failed'; reason: 'download' | 'identify' | 'lost'; detail: string }
  | { kind: 'deleted' };

export interface Topic {
  id: number;
  title: string;
  name: string;
  studio: string | null;
  quality: string | null;
  category: string;
  production: 'amateur' | 'artistic' | 'industrial' | null;
  tags: string[];
  filters: string[];
  size: number;
  seeders: number;
  leechers: number;
  added: number;
  /** null: a live search result, whose images come through /api/thumb. */
  images: string[] | null;
  state: TopicState;
  status: Status | null;
  /** The indexer of a release from another indexer; null for the tracker's own. */
  source: string | null;
  /** That release's page; null for the tracker's own. */
  link: string | null;
  /** 'tracker', or an external release's kind; an album is only linked to. */
  kind: 'tracker' | 'torrent' | 'album';
  /** An album's file count. */
  files: number | null;
  /** An album's videos and images, counted from its pages; null until counted. */
  videoCount: number | null;
  imageCount: number | null;
  /** The scene's other releases, from this tab or the other: one card per scene. */
  also: Also[];
  /** The download that already has this scene, through this release or another. */
  ownedBy: number | null;
}

/** Another release of a card's scene, with its own Add. */
export interface Also {
  id: number;
  /** The indexer; null for the tracker's own. */
  source: string | null;
  seeders: number;
  size: number;
  quality: string | null;
  link: string | null;
  state: TopicState;
}

export interface List {
  now: number;
  section: Section;
  updated: number;
  topicUrl: string;
  curatedFilters: string[];
  pending: number;
  topics: Topic[];
  /** Search replies only. */
  query?: string;
  error?: string | null;
}

/** Why the grab job took a release (absent for grabs older than the record). */
export interface GrabReason {
  query: string;
  indexer: string | null;
  seeders: number | null;
  size: number | null;
  published: string | null;
  copies: number;
}

/** One entry on the Grabs tab. */
export interface GrabLog {
  studio: string;
  title: string;
  at: number | null;
  keys: string[];
  reason: GrabReason | null;
  status: Status | null;
  /** The Stash scenes it became, for its poster. */
  scenes: SceneCardData[];
  /** Every scene it became was deleted from plab. */
  deleted: boolean;
}

export interface GrabLogReply {
  now: number;
  grabs: GrabLog[];
  /** Why there are no posters (Stash unconfigured or down); the grabs are still listed. */
  error: string | null;
}

export interface Line {
  at: number;
  level: string;
  msg: string;
}

export interface JobRun {
  started: number;
  finished: number | null;
  ok: boolean | null;
  error: string | null;
}

export interface Job {
  name: string;
  state: 'idle' | 'running' | 'watching' | 'restarting';
  since: number | null;
  pending: number | null;
  restart_at: number | null;
  next: number | null;
  step: Line | null;
  progress: [number, number] | null;
  lines: Line[];
  runs: JobRun[];
}

export interface AddReply {
  ok: boolean;
  queued?: boolean;
  name?: string;
  message?: string;
  error?: string;
}

export type ServerEvent =
  | { type: 'topicState'; id: number; state: TopicState }
  | { type: 'topicStatus'; id: number; status: Status | null }
  | ({ type: 'job' } & Job)
  | { type: 'listing'; section: Section }
  | { type: 'resync' }
  | { type: 'assistantDaily' }
  | { type: 'assistantTurn'; id: number; running: boolean; steps: Step[] }
  | { type: 'watchlist'; ids: string[] }
  | { type: 'votes'; votes: Votes }
  | { type: 'deleted'; ids: string[] };

/** Every voted Stash scene id and its vote. */
export type Votes = Record<string, 1 | -1>;

export interface StreamFile {
  index: number;
  name: string;
  length: number;
}

export interface Stats {
  progress: number;
  total: number;
  finished: boolean;
  mbps: number;
  peers: number;
  state: string;
  error?: string | null;
}

export interface SceneCardData {
  ref: string;
  id: string;
  title: string;
  studio: string | null;
  performers: string[];
  screenshot: string | null;
  /** Stash's short preview clip, played on hover. */
  preview: string | null;
  date: string | null;
  /** Seconds. */
  duration: number | null;
  link: string | null;
  oCounter: number;
  /** 1..100; null when unrated. */
  rating100: number | null;
  /** The file as it is, from Stash; null without a file or Stash's address. */
  stream: string | null;
  /** Stash's live MP4 transcode; seek by reloading with `&start=<secs>`. */
  transcode: string | null;
  /** The browser can play `stream` as it is. */
  directOk: boolean;
}

export type PickAction = 'watch' | 'stream' | 'download';

export interface PickData {
  ref: string;
  action: PickAction;
  reason: string;
}

export interface Source {
  title: string;
  url: string;
}

/** A tool call behind a reply. */
export interface Step {
  tool: string;
  query: string | null;
  done: boolean;
  /** Results returned; null while it runs, and for a web search. */
  count: number | null;
  error: string | null;
  /** The pages a web search read. */
  sources: Source[];
}

/** A card a message is about: `s:<scene>` or `t:<release>`. */
export interface Attached {
  ref: string;
  title: string;
}

export interface TurnData {
  seq: number;
  role: 'user' | 'assistant';
  text: string;
  picks: PickData[];
  error: string | null;
  steps: Step[];
  attached: Attached[];
}

export interface ConversationSummary {
  id: number;
  title: string;
  kind: 'recommend' | 'chat';
  updatedAt: number;
}

/** A picked release and the list it is on. */
/** `expired`: drawn from a stored search result whose search hit is gone; shown, not actionable. */
export type PickedTopic = Topic & { section: Section; expired?: boolean };

export interface Conversation extends ConversationSummary {
  now: number;
  topicUrl: string;
  /** What was missing when the conversation was built. */
  degraded: string[];
  /** Stash did not answer this read: watch picks could not be resolved. */
  scenesUnavailable: boolean;
  /** A reply is being written; `steps` is what it has done so far. */
  running: boolean;
  steps: Step[];
  turns: TurnData[];
  topics: PickedTopic[];
  scenes: SceneCardData[];
}

/** GET /api/assistant/daily: the picks For you shows. */
export interface Daily {
  conversation: Conversation | null;
  /** The local date the shown picks were made, YYYY-MM-DD. */
  generatedOn: string | null;
  /** Today's picks are being made; an `assistantDaily` event follows. */
  refreshing: boolean;
  /** Today's attempt failed, or the assistant is not set up. */
  error: string | null;
  /** The assistant can make picks (it has a key and a prompt); Refresh needs it. */
  ready: boolean;
}

/** A Stash play, however short: GET /api/plays. */
export interface PlayedScene extends SceneCardData {
  lastPlayedAt: number | null;
  playedSecs: number | null;
}

/** A voted scene: GET /api/votes/scenes. */
export interface VotedScene extends SceneCardData {
  vote: 1 | -1;
  votedAt: number;
}

export interface VotedReply {
  now: number;
  scenes: VotedScene[];
  error: string | null;
}

/** A queued scene: GET /api/watchlist. */
export interface WatchScene extends SceneCardData {
  addedAt: number;
}

export interface WatchlistReply {
  now: number;
  scenes: WatchScene[];
  error: string | null;
}

/** One auto-tag run (GET /api/autotag), newest first. */
export interface AutotagRun {
  id: number;
  finishedAt: number;
  embedded: number;
  embedFailed: number;
  skipped: number;
  training: number;
  vocab: number;
  /** Micro-averaged over the eligible tags, each at its own cutoff. */
  cvPrecision: number | null;
  cvRecall: number | null;
  tagged: number;
  tagsWritten: number;
  writeFailed: number;
  recordFailed: number;
  /** Why nothing was written, or the error the run failed with. */
  stopped: string | null;
}

/** A tag's CV numbers from the newest trained run (null when it has none), and how often it
 * was written and later removed by hand. */
export interface AutotagTagStat {
  tagId: string | null;
  name: string;
  support: number | null;
  precision: number | null;
  recall: number | null;
  /** Whether the job writes it now (it reaches the precision bar at some cutoff). */
  eligible: boolean | null;
  /** Its own cutoff; null when ineligible or not trained. */
  cutoff: number | null;
  /** Written and not pruned. */
  written: number;
  removed: number;
  /** Taken back by a prune. */
  pruned: number;
}

export interface AutotagTag {
  name: string;
  /** The probability it was written with; null for tags written before scores were kept. */
  score: number | null;
  /** The scene no longer carries it in Stash. */
  removed: boolean;
  /** Taken back by `plab autotag --prune` for falling ineligible. */
  pruned: boolean;
}

export interface AutotagScene {
  /** Absent when Stash no longer has the scene. */
  scene?: SceneCardData | null;
  sceneId: string;
  writtenAt: number;
  runId: number | null;
  tags: AutotagTag[];
}

export interface AutotagReply {
  enabled: boolean;
  nextRun: number;
  runs: AutotagRun[];
  tagStats: AutotagTagStat[];
  scenes: AutotagScene[];
  /** Why scenes could not be looked up in Stash; the rows are still listed. */
  error: string | null;
}

/** A shelf of the library on For you (`/api/discover`), none of them the assistant's. */
export interface DiscoverRow {
  key: 'grabbed' | 'performer' | 'studio' | 'archive';
  title: string;
  scenes: SceneCardData[];
}
