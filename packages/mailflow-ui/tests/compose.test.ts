import { describe, expect, it } from 'vitest';
import accounts from './fixtures/accounts.json';
import aliases from './fixtures/aliases.json';
import bodyFixture from './fixtures/body.json';
import detail from './fixtures/message-detail.json';
import {
  attachBlocker,
  buildQuote,
  emailOf,
  formatAddress,
  fromMessage,
  fromSavedDraft,
  isEmpty,
  isValidAddress,
  newDraft,
  openAuto,
  ownedAddresses,
  parseAddressInput,
  pickAlias,
  prefixSubject,
  quoteText,
  referencesOf,
  replyRecipients,
  sendBlocker,
  signatureFor,
  swapAuto,
  toDraftRequest,
  toSendRequest,
  unproxyImages,
  type Draft,
  type Identity,
} from '../src/lib/compose';
import type { Account, Alias, Body, MessageDetail } from '../src/lib/types';

const m = (over: Partial<MessageDetail> = {}): MessageDetail => ({ ...(detail as MessageDetail), ...over });
const body = bodyFixture as unknown as Body;
const id: Identity = { account: accounts[0], aliases: aliases as Alias[] };
const owned = ownedAddresses(id);
const incoming = (over: Partial<MessageDetail> = {}) =>
  m({
    from_name: 'Priya Shah',
    from_email: 'priya@x.com',
    to_addresses: [{ email: 'alex@example.com' }],
    cc_addresses: null,
    reply_to: null,
    ...over,
  });

describe('addresses', () => {
  it('formatAddress', () => {
    expect(formatAddress({ name: 'Priya Shah', email: 'priya@x.com' })).toBe('Priya Shah <priya@x.com>');
    expect(formatAddress({ email: 'priya@x.com' })).toBe('priya@x.com');
    expect(formatAddress({ name: 'Doe, Jane', email: 'j@x.com' })).toBe('"Doe, Jane" <j@x.com>');
    expect(formatAddress({ name: 'A "B" C', email: 'j@x.com' })).toBe('"A \\"B\\" C" <j@x.com>');
    expect(formatAddress({ name: 'A\r\nB', email: 'j@x.com' })).toBe('A B <j@x.com>');
  });

  it('parseAddressInput round-trips names with commas', () => {
    const text = formatAddress({ name: 'Doe, Jane', email: 'j@x.com' }) + ', b@x.com; c@x.com\nd@x.com,, ';
    expect(parseAddressInput(text)).toEqual(['"Doe, Jane" <j@x.com>', 'b@x.com', 'c@x.com', 'd@x.com']);
  });

  it('emailOf and isValidAddress', () => {
    expect(emailOf('Name <A@B.co>')).toBe('a@b.co');
    expect(emailOf(' A@B.co ')).toBe('a@b.co');
    for (const ok of ['a@b.co', 'Name <a@b.co>']) expect(isValidAddress(ok)).toBe(true);
    for (const bad of ['a@b', '@b.co', 'a b@c.co', 'Name <>']) expect(isValidAddress(bad)).toBe(false);
  });

  it('prefixSubject', () => {
    expect(prefixSubject('Re', 'Hello')).toBe('Re: Hello');
    expect(prefixSubject('Re', 'RE: Hello')).toBe('RE: Hello');
    expect(prefixSubject('Fwd', 'Fw: x')).toBe('Fw: x');
    expect(prefixSubject('Fwd', 'x')).toBe('Fwd: x');
    expect(prefixSubject('Re', null)).toBe('Re: ');
  });
});

describe('replyRecipients', () => {
  it('reply goes to the sender, or Reply-To', () => {
    expect(replyRecipients(incoming(), owned, false)).toEqual({ to: ['Priya Shah <priya@x.com>'], cc: [] });
    expect(replyRecipients(incoming({ reply_to: [{ email: 'list@x.com' }] }), owned, false).to).toEqual(['list@x.com']);
  });

  it('reply all: Cc is To + Cc minus you and the sender, deduplicated', () => {
    const r = replyRecipients(
      incoming({
        to_addresses: [{ email: 'alex@example.com' }, { email: 'Bob@x.com' }, { email: 'priya@x.com' }],
        cc_addresses: [{ email: 'bob@X.com' }, { email: 'carol@x.com' }],
      }),
      owned,
      true,
    );
    expect(r.to).toEqual(['Priya Shah <priya@x.com>']);
    expect(r.cc).toEqual(['Bob@x.com', 'carol@x.com']);
  });

  it('replying to your own message goes to its recipients', () => {
    const own = m({ from_email: 'alex@example.com', to_addresses: [{ email: 'bob@x.com' }], cc_addresses: null });
    const r = replyRecipients(own, owned, false);
    expect(r.to).toEqual(['bob@x.com']);
    expect(r.to.join()).not.toContain('alex@example.com');
    const viaAlias = m({ from_email: 'shop@example.com', to_addresses: [{ email: 'bob@x.com' }], cc_addresses: null });
    expect(replyRecipients(viaAlias, owned, false).to).toEqual(['bob@x.com']);
  });
});

describe('pickAlias and referencesOf', () => {
  it('pickAlias prefers delivery addresses, then To, then Cc', () => {
    const a = aliases as Alias[];
    expect(pickAlias(m({ delivery_addresses: ['shop@example.com'], to_addresses: [] }), a)).toBe(a[0].id);
    expect(pickAlias(m({ delivery_addresses: [], to_addresses: [{ email: 'SHOP@example.com' }] }), a)).toBe(a[0].id);
    expect(pickAlias(m({ delivery_addresses: [], to_addresses: [], cc_addresses: [{ email: 'shop@example.com' }] }), a)).toBe(a[0].id);
    expect(pickAlias(m({ delivery_addresses: ['alex@example.com'], to_addresses: [], cc_addresses: [] }), a)).toBeNull();
  });

  it('referencesOf', () => {
    expect(referencesOf(m({ thread_references: '<a0@e> <a1@e>', message_id: '<a1@e>' }))).toBe('<a0@e> <a1@e>');
    expect(referencesOf(m({ thread_references: '<a0@e>', message_id: '<m@e>' }))).toBe('<a0@e> <m@e>');
    expect(referencesOf(m({ thread_references: null, in_reply_to: '<p@e>', message_id: '<m@e>' }))).toBe('<p@e> <m@e>');
    expect(referencesOf(m({ thread_references: null, in_reply_to: null, message_id: null }))).toBeNull();
  });
});

describe('buildQuote', () => {
  it('reply quotes the body in a cite blockquote, escaping the sender', () => {
    const q = buildQuote('reply', incoming({ from_name: '<img src=x>' }), body);
    expect(q.startsWith('On ')).toBe(true);
    expect(q).toContain(' wrote:');
    expect(q).toContain('<blockquote type="cite">');
    expect(q).toContain('&lt;img');
    expect(q).not.toContain('<img src=x>');
    expect(q).toContain('Hi Alex,');
  });

  it('a text-only body is escaped with line breaks', () => {
    const q = buildQuote('reply', incoming(), { html: null, text: 'a <b>\nc', attachments: [] });
    expect(q).toContain('a &lt;b&gt;<br>c');
  });

  it('forward carries a header block, not a blockquote', () => {
    const q = buildQuote('forward', incoming(), body);
    for (const s of ['Forwarded message', 'From:', 'Date:', 'Subject:', 'To:']) expect(q).toContain(s);
    expect(q).not.toContain('<blockquote');
    expect(q).toContain('Hi Alex,');
  });
});

describe('fromMessage', () => {
  it('forward', () => {
    const d = fromMessage('forward', incoming({ subject: 'Plan' }), body, id);
    expect(d.kind).toBe('forward');
    expect(d.subject).toBe('Fwd: Plan');
    expect(d.to).toEqual([]);
    expect(d.attachments).toHaveLength(1);
    expect(d.attachments[0]).toMatchObject({
      filename: 'map.pdf',
      state: 'loading',
      source: { messageId: detail.id, part: '2' },
    });
  });

  it('reply', () => {
    const msg = incoming({ subject: 'Plan', message_id: '<m@e>' });
    const d = fromMessage('reply', msg, body, id);
    expect(d.attachments).toEqual([]);
    expect(d.inReplyTo).toBe('<m@e>');
    expect(d.signatureOn).toBe(true);
    expect(d.subject).toBe('Re: Plan');
    expect(d.to).toEqual(['Priya Shah <priya@x.com>']);
    expect(d.accountId).toBe(msg.account_id);
    const off = fromMessage('reply', msg, body, { ...id, account: { ...id.account, signature_enabled: false } });
    expect(off.signatureOn).toBe(false);
  });
});

describe('signatureFor', () => {
  it('alias signature, else account, null when disabled', () => {
    const a = aliases as Alias[];
    expect(signatureFor(id, a[0].id)).toBe('<p>Alex, Shop</p>');
    expect(signatureFor(id, null)).toBe('<p>— Alex</p>');
    expect(signatureFor({ ...id, account: { ...id.account, signature_enabled: false } }, a[0].id)).toBeNull();
  });
});

describe('unproxyImages', () => {
  const ID = '4d479e4f-9b21-4013-9c07-3fbc35f275b1';
  const path = `/api/mail/messages/${ID}/image?u=https%3A%2F%2Fcdn.x.com%2Fa.png`;
  it('restores the reference', () => {
    expect(unproxyImages(`<img src="${path}">`)).toBe('<img src="https://cdn.x.com/a.png">');
    expect(unproxyImages(`<img src="https://webmail.arsfeld.one${path}">`)).toBe('<img src="https://cdn.x.com/a.png">');
    expect(unproxyImages(`<img src="${path}&w=600">`)).toBe('<img src="https://cdn.x.com/a.png">');
    expect(unproxyImages(`<img src="${path}&amp;w=600">`)).toBe('<img src="https://cdn.x.com/a.png">');
  });
  it('leaves a malformed encoding unchanged', () => {
    const bad = `<img src="/api/mail/messages/${ID}/image?u=%E0%A4%A">`;
    expect(unproxyImages(bad)).toBe(bad);
  });
});

describe('isEmpty and blockers', () => {
  it('isEmpty', () => {
    const d = newDraft('acc');
    expect(isEmpty(d)).toBe(true);
    expect(isEmpty({ ...d, html: '<p></p>' })).toBe(true);
    expect(isEmpty({ ...d, html: '<p>&nbsp;</p>' })).toBe(true);
    expect(isEmpty({ ...d, to: ['a@b.co'] })).toBe(false);
    expect(isEmpty({ ...d, subject: 'x' })).toBe(false);
    expect(isEmpty({ ...d, html: '<p>hi</p>' })).toBe(false);
    expect(isEmpty({ ...d, attachments: [{ key: 'k', filename: 'f', contentType: 't', size: 1, state: 'ready' }] })).toBe(false);
  });

  it('sendBlocker', () => {
    const d = newDraft('acc');
    expect(sendBlocker(d)).toBe('Add a recipient.');
    expect(sendBlocker({ ...d, to: ['a@b.co'], cc: ['bad@'] })).toBe('Fix the address "bad@".');
    expect(sendBlocker({ ...d, to: ['a@b.co'] })).toBeNull();
  });

  it('attachBlocker', () => {
    const msg = 'Attachments are limited to 5 files and 15 MB.';
    const file = (size: number) => ({ key: 'k', filename: 'f', contentType: 't', size, state: 'ready' as const });
    expect(attachBlocker([file(1), file(1), file(1), file(1), file(1)], [{ size: 1 }])).toBe(msg);
    expect(attachBlocker([file(10 * 1024 * 1024)], [{ size: 6 * 1024 * 1024 }])).toBe(msg);
    expect(attachBlocker([file(1)], [{ size: 1 }])).toBeNull();
  });
});

describe('requests', () => {
  const proxied = '/api/mail/messages/4d479e4f-9b21-4013-9c07-3fbc35f275b1/image?u=https%3A%2F%2Fcdn.x.com%2Fa.png';
  const saved = { uid: 9, folder: 'Drafts', accountId: 'acc' };
  const base = (): Draft => ({
    ...newDraft('acc'),
    kind: 'reply',
    to: ['a@b.co'],
    subject: 'Re: x',
    html: `<p>hi <img src="${proxied}"></p>`,
    quoteHtml: `On d, p wrote:<blockquote><img src="${proxied}"></blockquote>`,
    signature: '<p>— Alex</p>',
    signatureOn: true,
    inReplyTo: '<m@e>',
    attachments: [
      { key: '1', filename: 'f.pdf', contentType: 'application/pdf', size: 3, state: 'ready', base64: 'QUJD' },
      { key: '2', filename: 'g.pdf', contentType: 'application/pdf', size: 3, state: 'failed' },
    ],
  });

  it('toSendRequest, fresh reply with signature', () => {
    const r = toSendRequest(base(), saved);
    expect(r.bodyIsHtml).toBe(true);
    expect(r.body).toBe('<p>hi <img src="https://cdn.x.com/a.png"></p>');
    expect(r.quotedBodyHtml).toContain('https://cdn.x.com/a.png');
    expect(r.quotedBodyHtml).not.toContain('/api/mail');
    expect('editedSignature' in r).toBe(false);
    expect('aliasId' in r).toBe(false);
    expect(r.attachments).toEqual([{ filename: 'f.pdf', content: 'QUJD', contentType: 'application/pdf' }]);
    expect(r.draft).toEqual(saved);
    expect(r.undoSeconds).toBe(10);
    expect(r.inReplyTo).toBe('<m@e>');
    expect(toSendRequest({ ...base(), aliasId: 'al' }, null).aliasId).toBe('al');
    expect('draft' in toSendRequest(base(), null)).toBe(false);
  });

  it('signature off and merged drafts', () => {
    expect(toSendRequest({ ...base(), signatureOn: false }, null).editedSignature).toBeNull();
    const merged = toSendRequest({ ...base(), merged: true }, null);
    expect(merged.editedSignature).toBeNull();
    expect('quotedBodyHtml' in merged).toBe(false);
  });

  it('toDraftRequest', () => {
    const r = toDraftRequest(base(), saved);
    expect(r.attachments).toEqual([{ filename: 'f.pdf', contentBase64: 'QUJD', contentType: 'application/pdf' }]);
    expect(r).toMatchObject({ existingUid: 9, existingFolder: 'Drafts', existingAccountId: 'acc' });
    expect(r.quotedBodyHtml).not.toContain('/api/mail');
    expect('editedSignature' in r).toBe(false);
    expect(toDraftRequest({ ...base(), merged: true }, null).editedSignature).toBeNull();
    expect('existingUid' in toDraftRequest(base(), null)).toBe(false);
  });

  it('fromSavedDraft is merged', () => {
    const d = fromSavedDraft(incoming({ subject: 'S' }), body, [{ email: 'hid@x.com' }]);
    expect(d).toMatchObject({ kind: 'draft', merged: true, signatureOn: false, bcc: ['hid@x.com'], subject: 'S' });
    expect(d.attachments[0].state).toBe('loading');
  });
});

describe('signature rule (the server ignores signature_enabled)', () => {
  const to = { to: ['a@b.co'], subject: 's', html: '<p>x</p>' };
  const off = { ...id, account: { ...id.account, signature_enabled: false } };

  it('a new message from an account with its signature switched off sends editedSignature: null', () => {
    const d = { ...newDraft('acc', off), ...to };
    expect(d.signature).toBeNull();
    expect(toSendRequest(d, null).editedSignature).toBeNull();
    expect(toDraftRequest(d, null).editedSignature).toBeNull();
  });

  it('a new message with no identity known sends none', () => {
    expect(toSendRequest({ ...newDraft('acc'), ...to }, null).editedSignature).toBeNull();
  });

  it('a shown and switched-on signature is left to the server; switched off it is null', () => {
    const d = { ...newDraft('acc', id), ...to };
    expect(d).toMatchObject({ signature: '<p>— Alex</p>', signatureOn: true });
    expect('editedSignature' in toSendRequest(d, null)).toBe(false);
    expect(toSendRequest({ ...d, signatureOn: false }, null).editedSignature).toBeNull();
  });

  it('an account with no signature text sends null even when enabled', () => {
    const none = { ...id, account: { ...id.account, signature: null }, aliases: [] };
    const d = fromMessage('reply', incoming(), body, none);
    expect(d.signature).toBeNull();
    expect(toSendRequest(d, null).editedSignature).toBeNull();
  });

  it('reply and forward carry the identity signature, the alias one when From is an alias', () => {
    const viaShop = incoming({ to_addresses: [{ email: 'shop@example.com' }] });
    expect(fromMessage('reply', viaShop, body, id).signature).toBe('<p>Alex, Shop</p>');
    expect(fromMessage('forward', incoming(), body, off).signature).toBeNull();
  });
});

describe('From identity on every opening', () => {
  it('forward defaults to the alias the message was addressed to', () => {
    const d = fromMessage('forward', incoming({ delivery_addresses: ['shop@example.com'] }), body, id);
    expect(d.aliasId).toBe(aliases[0].id);
  });

  it('a reopened draft written from an alias keeps that alias', () => {
    const a = aliases as Alias[];
    expect(fromSavedDraft(incoming({ from_email: 'Shop@example.com', account_id: a[0].account_id }), body, [], a).aliasId).toBe(a[0].id);
    expect(fromSavedDraft(incoming({ from_email: 'alex@example.com', account_id: a[0].account_id }), body, [], a).aliasId).toBeNull();
  });
});

describe('plain-text quote (the server builds text/plain from quotedBody)', () => {
  it('quoteText prefixes blockquoted lines per level', () => {
    expect(quoteText('On d, p wrote:<blockquote type="cite"><p>one</p><p>two<br>three</p><blockquote>deep</blockquote></blockquote>')).toBe(
      'On d, p wrote:\n> one\n>\n> two\n> three\n>\n> > deep',
    );
    expect(quoteText('<style>p{}</style><p>a   b</p>')).toBe('a b');
  });

  it('a reply sends the quote as "> " text on send and draft save', () => {
    const d = fromMessage('reply', incoming(), body, id);
    const r = toSendRequest(d, null);
    expect(r.quotedBody).toMatch(/^\n\n---\nOn .*, Priya Shah <priya@x\.com> wrote:\n> Hi Alex,/);
    expect(r.quotedBody).not.toContain('<p>');
    expect(r.quotedBody).not.toContain('alert');
    expect(toDraftRequest(d, null).quotedBody).toBe(r.quotedBody);
  });

  it('a forward sends its header block as plain text', () => {
    const r = toSendRequest(fromMessage('forward', incoming({ subject: 'Plan' }), body, id), null);
    expect(r.quotedBody).toMatch(/^\n\n---------- Forwarded message ----------\nFrom: Priya Shah <priya@x\.com>\nDate: .*\nSubject: Plan\nTo: alex@example\.com\n\nHi Alex,/);
  });

  it('a merged draft sends no quotedBody', () => {
    expect('quotedBody' in toSendRequest(fromSavedDraft(incoming(), body, []), null)).toBe(false);
  });
});

describe('automatic Cc and Bcc', () => {
  const acct = (cc: string[], bcc: string[] = []): Account => ({ ...id.account, auto_cc_addresses: cc, auto_bcc_addresses: bcc });

  it('are added to new, reply and forward drafts, deduplicated against the recipients', () => {
    const lists = { ...id, account: acct(['boss@x.com', 'PRIYA@x.com'], ['archive@x.com', 'boss@x.com']) };
    expect(newDraft('acc', lists)).toMatchObject({ cc: ['boss@x.com', 'PRIYA@x.com'], bcc: ['archive@x.com'] });
    const reply = fromMessage('reply', incoming(), body, lists);
    expect(reply.cc).toEqual(['boss@x.com']);
    expect(reply.bcc).toEqual(['archive@x.com']);
    expect(fromMessage('forward', incoming(), body, lists).cc).toEqual(['boss@x.com', 'PRIYA@x.com']);
  });

  it('a reopened draft gets none', () => {
    expect(fromSavedDraft(incoming(), body, []).auto).toBeNull();
  });

  it('switching account removes only what was placed and never re-adds a removed address', () => {
    const o = openAuto({ to: ['a@x.com'], cc: ['mine@x.com'], bcc: [] }, acct(['boss@x.com', 'peer@x.com'], ['arch@x.com']));
    expect(o.cc).toEqual(['mine@x.com', 'boss@x.com', 'peer@x.com']);
    // The user removed peer@ by hand.
    const now = { to: ['a@x.com'], cc: ['mine@x.com', 'boss@x.com'], bcc: o.bcc };
    const s1 = swapAuto(now, o.auto, acct(['peer@x.com', 'other@x.com']));
    expect(s1.cc).toEqual(['mine@x.com', 'other@x.com']);
    expect(s1.bcc).toEqual([]);
    const s2 = swapAuto({ ...now, cc: s1.cc, bcc: s1.bcc }, s1.auto, acct(['boss@x.com', 'peer@x.com'], ['arch@x.com']));
    expect(s2.cc).toEqual(['mine@x.com', 'boss@x.com']);
    expect(s2.bcc).toEqual(['arch@x.com']);
  });
});

describe('minor rules', () => {
  it('Cc or Bcc alone is not a recipient (the server requires To)', () => {
    expect(sendBlocker({ ...newDraft('acc'), cc: ['a@b.co'] })).toBe('Add a recipient.');
    expect(sendBlocker({ ...newDraft('acc'), bcc: ['a@b.co'] })).toBe('Add a recipient.');
  });

  it('a saved draft with an empty html loads its text', () => {
    const d = fromSavedDraft(incoming(), { html: '', text: 'plain\nline', attachments: [] }, []);
    expect(d.html).toBe('plain<br>line');
  });
});
