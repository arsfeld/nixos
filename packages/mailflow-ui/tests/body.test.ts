import { describe, expect, test } from 'vitest';
import { prepareBody } from '../src/lib/body';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const csp = (doc: Document) =>
  doc.head.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '';
const body = (html: string | null, text: string | null = null) => ({ html, text, attachments: [] });

describe('prepareBody', () => {
  test('injects a CSP that blocks scripts and remote images', () => {
    const doc = parse(prepareBody(body('<p>hi</p>'), { remoteImages: false, dark: false }));
    expect(doc.head.firstElementChild?.getAttribute('http-equiv')).toBe('Content-Security-Policy');
    const policy = csp(doc);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'none'");
    const img = policy.split(';').find((d) => d.trim().startsWith('img-src'))!;
    expect(img).not.toMatch(/https?:/);
    expect(img).toContain('data:');
  });

  test('remote images allowed only when asked', () => {
    const policy = csp(parse(prepareBody(body('<p>hi</p>'), { remoteImages: true, dark: false })));
    expect(policy.split(';').find((d) => d.trim().startsWith('img-src'))).toContain('https:');
  });

  test('strips active content', () => {
    const doc = parse(prepareBody(body(
      '<script>alert(1)</script><img src="x" onload="alert(2)" onerror="alert(3)">' +
      '<meta http-equiv="refresh" content="0;url=https://evil"><iframe src="https://evil"></iframe>' +
      '<object data="x"></object><embed src="x"><form action="https://evil"><input></form>' +
      '<a href="javascript:alert(4)">x</a><link rel="stylesheet" href="https://evil/s.css">',
    ), { remoteImages: false, dark: false }));
    expect(doc.querySelectorAll('script, iframe, object, embed, form, link').length).toBe(0);
    expect(doc.querySelectorAll('meta[http-equiv="refresh"]').length).toBe(0);
    const all = [...doc.querySelectorAll('*')];
    expect(all.some((el) => [...el.attributes].some((a) => a.name.startsWith('on')))).toBe(false);
    expect(doc.querySelector('a')?.getAttribute('href')).toBeNull();
  });

  test('links open outside', () => {
    const doc = parse(prepareBody(body('<a href="https://ok.example">ok</a>'), { remoteImages: false, dark: false }));
    const a = doc.querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  test('plain text is escaped and autolinked', () => {
    const doc = parse(prepareBody(body(null, 'Hi <b>there</b>\nsee https://maps.example/cabin'), { remoteImages: false, dark: false }));
    const pre = doc.querySelector('.plain')!;
    expect(pre.textContent).toContain('<b>there</b>');
    expect(pre.querySelector('b')).toBeNull();
    expect(pre.querySelector('a')?.getAttribute('href')).toBe('https://maps.example/cabin');
  });

  test('bare URLs in HTML mail are autolinked, existing links and styles left alone', () => {
    // An Outlook-sent Zoom invite: the HTML part carries its URLs as plain text.
    const html =
      '<style>a{color:red} /* https://not.a.link */</style>' +
      'Join Zoom Meeting<br>https://x.zoom.us/j/831?pwd=Rf.1&amp;from=addon<br>' +
      'agenda (https://docs.zoom.us/agenda/doc/d4?from=addon).<br>' +
      '<a href="https://ok.example">see https://inside.example</a>';
    const doc = parse(prepareBody(body(html), { remoteImages: false, dark: false }));
    const links = [...doc.body.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://x.zoom.us/j/831?pwd=Rf.1&from=addon',
      'https://docs.zoom.us/agenda/doc/d4?from=addon',
      'https://ok.example',
    ]);
    expect(links.every((a) => a.getAttribute('target') === '_blank')).toBe(true);
    expect(doc.body.textContent).toContain('agenda (https://docs.zoom.us/agenda/doc/d4?from=addon).');
    expect(doc.body.querySelector('style')?.textContent).toContain('https://not.a.link');
  });

  test('base styles follow the colour scheme', () => {
    const light = prepareBody(body(null, 'x'), { remoteImages: false, dark: false });
    expect(light).toContain('-apple-system');
    expect(light).not.toContain('color-scheme: dark');
    // Plain text, and HTML MailFlow has dark CSS for, go dark; other HTML stays on light paper.
    expect(prepareBody(body(null, 'x'), { remoteImages: false, dark: true })).toContain('color-scheme: dark');
    expect(prepareBody(body('<p>x</p>'), { remoteImages: false, dark: true })).not.toContain('color-scheme: dark');
    const withDark = prepareBody({ ...body('<p>x</p>'), darkCss: 'p{color:#eee}' }, { remoteImages: false, dark: true });
    expect(withDark).toContain('color-scheme: dark');
    expect(withDark).toContain('p{color:#eee}');
  });

  test('blocked remote images are hidden, not shown broken', () => {
    const html = '<img src="https://tracker.example/p.gif"><img src="data:image/png;base64,AA"><img src="/api/mail/messages/1/image?u=x">';
    const doc = parse(prepareBody(body(html), { remoteImages: false, dark: false }));
    const imgs = [...doc.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['data:image/png;base64,AA', '/api/mail/messages/1/image?u=x']);
    const shown = parse(prepareBody(body(html), { remoteImages: true, dark: false }));
    expect(shown.querySelectorAll('img').length).toBe(3);
  });

  test('no padding of its own around the mail, except the paper card in dark mode', () => {
    const pad = (html: string) => /body \{[^}]*padding: ([^;]+);/.exec(html)?.[1];
    expect(pad(prepareBody(body('<p>x</p>'), { remoteImages: false, dark: false }))).toBe('0');
    expect(pad(prepareBody(body(null, 'x'), { remoteImages: false, dark: true }))).toBe('0');
    expect(pad(prepareBody(body('<p>x</p>'), { remoteImages: false, dark: true }))).toBe('16px');
  });
});
