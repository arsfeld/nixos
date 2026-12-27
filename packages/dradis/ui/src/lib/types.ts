// Mirrors src/model.rs.
export interface Section<T> {
  data: T | null;
  error: string | null;
  updated: number | null;
}
export interface Problem {
  severity: 'critical' | 'warning';
  title: string;
  detail: string;
  target: string;
}
export interface PoolDevice {
  id: number;
  name: string | null;
  size: number | null;
  allocated: number | null;
  errors: number;
  missing: boolean;
}
export interface Pool {
  name: string;
  mount: string;
  total: number;
  used: number;
  avail: number;
  profile: string;
  devices: PoolDevice[];
  scrub: { state: string; started: number; errors: number } | null;
}
export interface Disk {
  name: string;
  model: string;
  capacity: number;
  rotational: boolean;
  temp: number;
  hours: number;
  failing: boolean;
  suspect: boolean;
  reasons: string[];
  life: number | null;
  collected: number;
}
export type Series = [number, number][];
export interface System {
  cpu: number;
  iowait: number;
  cores: number;
  load: [number, number, number];
  mem_used: number;
  mem_total: number;
  temp: number | null;
  net_in: number;
  net_out: number;
  uptime: number;
  history: { cpu: Series; mem: Series; temp: Series; net_in: Series; net_out: Series };
}
export type Health = 'up' | 'down' | 'offline' | 'unknown';
export interface Service {
  name: string;
  title: string;
  category: string;
  icon: string | null;
  url: string | null;
  unit: string | null;
  remote: boolean;
  health: Health;
  detail: string;
  latency_ms: number | null;
}
export interface Timer {
  name: string;
  activates: string;
  next: number | null;
  last: number | null;
  running: boolean;
  result: string | null;
}
export interface Units {
  failed: { name: string; description: string }[];
  timers: Timer[];
  running: number;
}
export interface Backup {
  name: string;
  kind: string;
  last_snapshot: string | null;
  age_hours: number | null;
  max_age_hours: number;
  ok: boolean;
  error: string | null;
}
export interface Stream {
  title: string;
  user: string;
  player: string;
  paused: boolean;
  transcoding: boolean;
  progress: number;
}
export interface Transfer {
  down: number;
  up: number;
  active: number | null;
  total: number | null;
}
export interface Exit {
  slot: number;
  option: string;
  state: string;
  country: string | null;
}
export interface Snapshot {
  host: string;
  now: number;
  problems: Problem[];
  pools: Section<Pool[]>;
  disks: Section<Disk[]>;
  system: Section<System>;
  services: Section<Service[]>;
  units: Section<Units>;
  containers: Section<{ name: string; state: string; health: string | null }[]>;
  backups: Section<Backup[]>;
  plex: Section<Stream[]>;
  jellyfin: Section<Stream[]>;
  transmission: Section<Transfer>;
  qbittorrent: Section<Transfer>;
  exits: Section<Exit[]>;
}
