import { beforeEach, describe, expect, test, vi } from 'vitest';
import folders from './fixtures/folders.json';
import counts from './fixtures/category-counts.json';
import { archiveFolder, folderLabel, mailboxes, sortFolders } from '../src/lib/mailboxes.svelte';
import { api } from '../src/lib/api';

vi.mock('../src/lib/api', () => ({ api: { unreadCounts: vi.fn(), categoryCounts: vi.fn() } }));
const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
import type { Folder } from '../src/lib/types';

test('inbox first, then role folders, then the rest', () => {
  const extra = { ...folders[0], id: 'f9', path: 'Receipts', name: 'Receipts', special_use: null };
  const sorted = sortFolders([...(folders as Folder[]), extra as Folder]);
  expect(sorted.map(folderLabel)).toEqual(['Inbox', 'Archive', 'Trash', 'Receipts']);
  expect(archiveFolder(sorted)?.path).toBe('Archive');
});

describe('category counts', () => {
  beforeEach(() => {
    mocked.unreadCounts.mockReset().mockResolvedValue({ total: 0, byAccount: {} });
    mocked.categoryCounts.mockReset();
    mailboxes.categoryCounts = { counts: {}, totals: {} };
  });

  test('category counts follow the account', async () => {
    mocked.categoryCounts.mockResolvedValue(counts);
    await mailboxes.refreshCounts('acc-1');
    expect(mocked.categoryCounts).toHaveBeenCalledWith('acc-1');
    expect(mailboxes.categoryCounts).toEqual(counts);
  });

  test("a stale account's counts are ignored", async () => {
    let slow!: (v: unknown) => void;
    mocked.categoryCounts.mockReturnValueOnce(new Promise((r) => (slow = r)));
    const first = mailboxes.refreshCounts('acc-1');
    const second = { counts: { primary: 1 }, totals: { primary: 2 } };
    mocked.categoryCounts.mockResolvedValueOnce(second);
    await mailboxes.refreshCounts('acc-2');
    slow(counts);
    await first;
    expect(mailboxes.categoryCounts).toEqual(second);
  });

  test('a failure keeps the old counts', async () => {
    mocked.categoryCounts.mockResolvedValueOnce(counts);
    await mailboxes.refreshCounts();
    mocked.categoryCounts.mockRejectedValueOnce(new Error('down'));
    await mailboxes.refreshCounts();
    expect(mailboxes.categoryCounts).toEqual(counts);
  });
});
