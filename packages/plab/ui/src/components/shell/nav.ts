import type { IconName } from './Icon.svelte';

export const PAGES: { page: 'daily' | 'browse' | 'library' | 'activity' | 'assistant'; href: string; name: string; icon: IconName }[] = [
  { page: 'daily', href: '/', name: 'For you', icon: 'daily' },
  { page: 'browse', href: '/browse/tracker', name: 'Browse', icon: 'browse' },
  { page: 'library', href: '/library/watchlist', name: 'Library', icon: 'library' },
  { page: 'activity', href: '/activity/jobs', name: 'Activity', icon: 'activity' },
  { page: 'assistant', href: '/assistant', name: 'Assistant', icon: 'assistant' },
];
