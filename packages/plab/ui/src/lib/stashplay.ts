/** Five stars on Stash's 1..100 scale: a star is 20. */
export const stars = (rating100: number | null) => (rating100 ? Math.min(5, Math.max(1, Math.round(rating100 / 20))) : 0);

/** The rating after clicking star `star` (1..5): the current star clears it. */
export const clickStar = (rating100: number | null, star: number): number | null =>
  stars(rating100) === star ? null : star * 20;

/** Stash's MP4 transcode from `start` seconds: it cannot seek, so a seek reloads it. */
export const transcodeAt = (url: string, start: number) =>
  start >= 1 ? `${url}&start=${Math.floor(start)}` : url;

/** `m:ss`, or `h:mm:ss` from an hour. */
export function clock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
