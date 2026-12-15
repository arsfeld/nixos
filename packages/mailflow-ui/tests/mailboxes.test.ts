import { expect, test } from 'vitest';
import folders from './fixtures/folders.json';
import { archiveFolder, folderLabel, sortFolders } from '../src/lib/mailboxes.svelte';
import type { Folder } from '../src/lib/types';

test('inbox first, then role folders, then the rest', () => {
  const extra = { ...folders[0], id: 'f9', path: 'Receipts', name: 'Receipts', special_use: null };
  const sorted = sortFolders([...(folders as Folder[]), extra as Folder]);
  expect(sorted.map(folderLabel)).toEqual(['Inbox', 'Archive', 'Trash', 'Receipts']);
  expect(archiveFolder(sorted)?.path).toBe('Archive');
});
