import { describe, expect, test } from 'vitest';
import unified from './fixtures/messages-unified.json';
import counts from './fixtures/category-counts.json';
import { CATEGORIES, categoryLabel, senderChoices, visibleTabs } from '../src/lib/categories';
import { groupConversations } from '../src/lib/messages.svelte';
import type { Message } from '../src/lib/types';

const rows = () => structuredClone(unified.messages) as Message[];

// One conversation per row, each from the given address.
function convsFrom(...emails: (string | null)[]) {
  return groupConversations(
    rows().slice(0, emails.length).map((m, i) => ({ ...m, thread_id: `t${i}`, from_email: emails[i] })),
  );
}

describe('tabs', () => {
  test('tabs follow totals and keep primary', () => {
    expect(visibleTabs({ newsletter: 3, promotion: 0 })).toEqual(['primary', 'newsletter']);
    expect(visibleTabs({})).toEqual(['primary']);
    expect(visibleTabs(counts.totals)).toEqual(['primary', 'newsletter', 'automated', 'promotion']);
  });

  test('labels', () => {
    expect(CATEGORIES.map(categoryLabel)).toEqual(['Primary', 'Newsletters', 'Automated', 'Promotions', 'Social']);
  });
});

describe('senderChoices', () => {
  test('one sender gives address and domain', () => {
    const convs = convsFrom('Deals@News.Example');
    expect(senderChoices(convs)).toEqual({ messageId: convs[0].latest.id, address: 'deals@news.example', domain: '@news.example' });
  });

  test('freemail hides the domain', () => {
    expect(senderChoices(convsFrom('someone@gmail.com'))?.domain).toBeNull();
    expect(senderChoices(convsFrom('x@proton.me'))?.domain).toBeNull();
  });

  test('mixed senders give nothing', () => {
    expect(senderChoices(convsFrom('a@x.example', 'b@x.example'))).toBeNull();
    expect(senderChoices(convsFrom('a@x.example', ' A@X.example '))).not.toBeNull();
  });

  test('no address gives nothing', () => {
    expect(senderChoices(convsFrom(null))).toBeNull();
    expect(senderChoices(convsFrom('undisclosed'))).toBeNull();
    expect(senderChoices([])).toBeNull();
  });
});
