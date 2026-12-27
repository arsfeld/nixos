import type { Disk, Pool, Service } from './types';

function scaled(n: number, step: number, units: string[]): string {
  let i = 0;
  while (n >= step && i < units.length - 1) {
    n /= step;
    i++;
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}
/** Disk makers' decimal units, so a 14 TB drive reads 14.0 TB. */
export const bytes = (n: number) => scaled(n, 1000, ['B', 'kB', 'MB', 'GB', 'TB', 'PB']);
export const memory = (n: number) => scaled(n, 1024, ['B', 'KiB', 'MiB', 'GiB']);
export const bits = (n: number) => scaled(n, 1000, ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s']);
export const rate = (n: number) => `${bytes(n)}/s`;

/** One unit, rounded down: 45 s, 12 min, 5 h, 3 days. */
export function span(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return `${Math.floor(s)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 2 * 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} days`;
}
export const ago = (t: number, now: number) => (now - t < 60 ? 'just now' : `${span(now - t)} ago`);
export const until = (t: number, now: number) => (t <= now ? 'now' : `in ${span(t - now)}`);
export const age = (hours: number) => (hours < 8766 ? span(hours * 3600) : `${(hours / 8766).toFixed(1)} years`);

export const percentUsed = (p: Pool) => (100 * p.used) / Math.max(1, p.used + p.avail);

/** The disk a btrfs device is on: sda3 is on sda, nvme0n1p2 on nvme0 (problems.rs). */
export const baseDisk = (dev: string) => (dev.startsWith('nvme') ? dev.replace(/n\d+(p\d+)?$/, '') : dev.replace(/\d+$/, ''));

export const poolOf = (disk: Disk, pools: Pool[]) =>
  pools.find((p) => p.devices.some((d) => d.name && baseDisk(d.name) === disk.name));

const ORDER = ['Media', 'Downloads', 'Management', 'Files', 'Photos', 'Home', 'Development', 'System', 'Security', 'Utilities'];

/** Services matching every word of the query, grouped, known categories first, Background last. */
export function group(services: Service[], query: string): [string, Service[]][] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<string, Service[]>();
  for (const s of services) {
    const text = `${s.name} ${s.title} ${s.category}`.toLowerCase();
    if (words.every((w) => text.includes(w))) groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  }
  const rank = (c: string) => (c === 'Background' ? 1000 : ORDER.includes(c) ? ORDER.indexOf(c) : 500);
  for (const list of groups.values()) list.sort((a, b) => a.title.localeCompare(b.title));
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}
