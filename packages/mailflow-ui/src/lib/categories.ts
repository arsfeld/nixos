// MailFlow's categories of Inbox mail, as tabs, and who a "file this sender" choice applies to.
import type { Conversation } from './messages.svelte';
import type { Category, CategoryCounts } from './types';

// Tab order.
export const CATEGORIES: readonly Category[] = ['primary', 'newsletter', 'automated', 'promotion', 'social'];

const LABELS: Record<Category, string> = {
  primary: 'Primary',
  newsletter: 'Newsletters',
  automated: 'Automated',
  promotion: 'Promotions',
  social: 'Social',
};

export const categoryLabel = (c: Category) => LABELS[c];

// A tab with no mail at all is hidden; Primary always shows.
export function visibleTabs(totals: CategoryCounts['totals']): Category[] {
  return CATEGORIES.filter((c) => c === 'primary' || (totals[c] ?? 0) > 0);
}

// Domains where people have personal addresses: a rule for the whole domain would file
// personal mail with bulk mail, so only the single address is offered.
export const FREEMAIL: ReadonlySet<string> = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
  'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'fastmail.com', 'gmx.com',
]);

// The sender a "file always" choice would match, when every conversation's latest message
// comes from the same address. MailFlow builds the rule from `messageId`'s sender.
export function senderChoices(convs: Conversation[]): { messageId: string; address: string; domain: string | null } | null {
  if (!convs.length) return null;
  const addresses = new Set(convs.map((c) => (c.latest.from_email ?? '').trim().toLowerCase()));
  if (addresses.size !== 1) return null;
  const [address] = addresses;
  const at = address.lastIndexOf('@');
  if (at <= 0 || at === address.length - 1 || /\s/.test(address)) return null;
  const host = address.slice(at + 1);
  return { messageId: convs[0].latest.id, address, domain: FREEMAIL.has(host) ? null : '@' + host };
}
