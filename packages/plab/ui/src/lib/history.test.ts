import { expect, it } from 'vitest';
import { byDate } from './history';

it('groups conversations by when they were last used', () => {
  const now = new Date(2026, 11, 27, 15);
  const at = (...d: [number, number, number, number]) => new Date(...d).getTime() / 1000;
  const c = (id: number, updatedAt: number) => ({ id, title: '', kind: 'chat' as const, updatedAt });
  const groups = byDate(
    [
      c(1, at(2026, 11, 27, 1)),
      c(2, at(2026, 11, 26, 23)),
      c(3, at(2026, 11, 22, 9)),
      c(4, at(2026, 10, 3, 9)),
      c(5, at(2026, 10, 1, 9)),
    ],
    now,
  );
  expect(groups.map(([, l]) => l.map((x) => x.id))).toEqual([[1], [2], [3], [4, 5]]);
  expect(groups.slice(0, 3).map(([l]) => l)).toEqual(['Today', 'Yesterday', 'Last 7 days']);
});
