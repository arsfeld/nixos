// Message bodies, fetched once per (id, remote images) and shared by the reading pane and
// the summary.
import { api } from './api';
import type { Body } from './types';

const cache = new Map<string, Promise<Body>>();

export function loadBody(id: string, remoteImages = false): Promise<Body> {
  const key = `${id}:${remoteImages ? 1 : 0}`;
  let p = cache.get(key);
  if (!p) {
    p = api.body(id, remoteImages);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export function bodyText(b: Body): string {
  if (b.text?.trim()) return b.text;
  if (!b.html) return '';
  return new DOMParser().parseFromString(b.html, 'text/html').body.textContent?.replace(/\s+\n/g, '\n').trim() ?? '';
}
