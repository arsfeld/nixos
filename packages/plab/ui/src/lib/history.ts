import type { ConversationSummary } from './types';

/** Conversations under the day they were last used: Today, Yesterday, the last week, then
 * by month. The list is newest first already, and stays so. */
export function byDate(list: ConversationSummary[], now: Date): [string, ConversationSummary[]][] {
  const midnight = (daysAgo: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime() / 1000;
  const label = (t: number) => {
    if (t >= midnight(0)) return 'Today';
    if (t >= midnight(1)) return 'Yesterday';
    if (t >= midnight(7)) return 'Last 7 days';
    return new Date(t * 1000).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  };
  const out: [string, ConversationSummary[]][] = [];
  for (const c of list) {
    const l = label(c.updatedAt);
    const last = out.at(-1);
    if (last?.[0] === l) last[1].push(c);
    else out.push([l, [c]]);
  }
  return out;
}
