// Sample data for `VITE_MOCK=1 npm run dev`: the healthy look plus one of each trouble.
import type { Health, Section, Series, Service, Snapshot } from './types';

const now = Math.floor(Date.now() / 1000);
const H = 3600;
const D = 24 * H;
const ok = <T>(data: T): Section<T> => ({ data, error: null, updated: now });
const wave = (base: number, swing: number): Series =>
  Array.from({ length: 60 }, (_, i) => [now - (59 - i) * 60, base + swing * Math.sin(i / 5) * Math.cos(i / 13)]);
const svc = (title: string, category: string, health: Health = 'up', url = true, detail = ''): Service => ({
  name: title.toLowerCase().replaceAll(' ', '-'),
  title,
  category,
  icon: title.toLowerCase().replaceAll(' ', '-'),
  url: url ? `https://${title.toLowerCase()}.example` : null,
  unit: null,
  remote: health === 'offline',
  health,
  detail,
  latency_ms: health === 'up' && url ? 12 : null,
});
const disk = (name: string, model: string, capacity: number, temp: number, hours: number, life: number | null, failing = false) => ({
  name, model, capacity, rotational: life === null, temp, hours, failing, suspect: failing,
  reasons: failing ? ['SSD Wear Leveling Count'] : [], life, collected: now - 15 * H,
});

export const snapshot: Snapshot = {
  host: 'galactica',
  now,
  problems: [
    { severity: 'critical', title: 'Disk sdb is failing SMART', detail: 'Root pool, 4% life left', target: 'storage' },
    { severity: 'critical', title: 'Kavita is down', detail: 'connection refused', target: 'services' },
    { severity: 'warning', title: 'Disk sda is nearly worn out', detail: 'Root pool, 15% life left', target: 'storage' },
  ],
  pools: ok([
    {
      name: 'Root', mount: '/', total: 494e9, used: 393e9, avail: 95e9, profile: 'raid1',
      devices: ['sdb3', 'sda3'].map((name, i) => ({ id: i + 3, name, size: 494e9, allocated: 468e9, errors: 0, missing: false })),
      scrub: { state: 'finished', started: now - 26 * D, errors: 0 },
    },
    {
      name: 'Storage', mount: '/mnt/data', total: 22e12, used: 15.6e12, avail: 6.4e12, profile: 'raid1',
      devices: [['sdc', 8e12, 5.4e12], ['sdf', 8e12, 5.4e12], ['sde', 14e12, 11.4e12], ['sdd', 14e12, 11.4e12]].map(
        ([name, size, allocated], i) => ({ id: i + 1, name: name as string, size: size as number, allocated: allocated as number, errors: 0, missing: false }),
      ),
      scrub: { state: 'finished', started: now - 26 * D, errors: 0 },
    },
  ]),
  disks: ok([
    disk('sda', 'SAMSUNG MZ7LN512HAJQ', 512e9, 31, 50834, 15),
    disk('sdb', 'SAMSUNG MZ7LN512HAJQ', 512e9, 27, 57713, 4, true),
    disk('sdc', 'WDC WD80EFAX', 8e12, 45, 41746, null),
    disk('sde', 'ST14000NM0121', 14e12, 44, 22544, null),
  ]),
  system: ok({
    cpu: 12, iowait: 14, cores: 16, load: [5.8, 5.7, 5.4], mem_used: 12.4e9, mem_total: 33.4e9, temp: 35,
    net_in: 13.1e6, net_out: 205e6, uptime: 19 * D,
    history: { cpu: wave(14, 8), mem: wave(37, 2), temp: wave(35, 4), net_in: wave(13e6, 4e6), net_out: wave(200e6, 60e6) },
  }),
  services: ok([
    ...['Plex', 'Jellyfin', 'Audiobookshelf', 'Komga', 'Tautulli', 'Romm'].map((t) => svc(t, 'Media')),
    svc('Kavita', 'Media', 'down', true, 'connection refused, unit is failed'),
    ...['Transmission', 'qBittorrent', 'Bitmagnet', 'Pinchflat'].map((t) => svc(t, 'Downloads')),
    ...['Sonarr', 'Radarr', 'Prowlarr'].map((t) => svc(t, 'Management')),
    svc('Home Assistant', 'Home'),
    svc('Forgejo', 'Development'),
    svc('Codeman', 'Development', 'offline', true, 'no answer in 10 s'),
    svc('postgresql', 'Background', 'up', false, 'active'),
    svc('qdrant', 'Background', 'up', false, 'active'),
  ]),
  units: ok({
    failed: [{ name: 'podman-kavita.service', description: 'Kavita' }],
    running: 141,
    timers: [
      { name: 'rustic-ovh', activates: '', next: now + 6 * D, last: now - 10 * H, running: false, result: 'success' },
      { name: 'immich-pixel-sync', activates: '', next: now + 56 * 60, last: now - 200, running: true, result: 'success' },
      { name: 'sync-box', activates: '', next: now + 10 * H, last: now - 6 * D, running: false, result: 'exit-code' },
      { name: 'btrfs-scrub@-', activates: '', next: now + 4 * D, last: null, running: false, result: null },
    ],
  }),
  containers: ok([]),
  backups: ok(
    [['ovh', 'rustic', 10, 192], ['local', 'restic', 12, 48], ['pegasus', 'restic', 7, 192]].map(([name, kind, hours, max]) => ({
      name: name as string, kind: kind as string, last_snapshot: new Date((now - (hours as number) * H) * 1000).toISOString(),
      age_hours: hours as number, max_age_hours: max as number, ok: true, error: null,
    })),
  ),
  plex: { data: null, error: 'Tautulli is not connected to Plex', updated: null },
  jellyfin: ok([{ title: 'Battlestar Galactica - 33', user: 'alex', player: 'Living room TV', paused: false, transcoding: true, progress: 42 }]),
  transmission: ok({ down: 0, up: 2.4e6, active: 8, total: 13 }),
  qbittorrent: ok({ down: 5.1e6, up: 1.2e6, active: null, total: null }),
  exits: ok([
    { slot: 1, option: 'BR Streaming Optimized', state: 'up', country: 'BR' },
    { slot: 2, option: 'Off', state: 'off', country: null },
  ]),
};
