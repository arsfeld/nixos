// Turns a MailFlow body into a self-contained document for <iframe sandbox srcdoc>.
//
// MailFlow sanitizes HTML on the server (backend/src/services/emailSanitizer.js); this is a
// second layer. The iframe has no allow-scripts, the CSP below forbids scripts and anything
// remote except images the user asked for, and active elements and on* handlers are removed
// so nothing depends on any one of those layers alone.

import type { Body } from './types';

const FONT = '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif';
const REMOVE = 'script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, link, base, meta, noscript';

function csp(remoteImages: boolean) {
  // 'self' covers MailFlow's own image and attachment endpoints (same origin via allow-same-origin).
  const img = remoteImages ? "'self' data: cid: blob: https:" : "'self' data: cid: blob:";
  return `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:; media-src 'none'`;
}

function escape(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

// A bare http(s) URL in text; trailing sentence punctuation stays outside the link.
const URL_RE = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}']/g;

// Turns bare URLs in text into links, in plain-text bodies and in HTML mail that carries its
// URLs as text (Outlook-sent invites do), as other mail clients do. Text already inside a
// link, a <style> or a <title> is left alone.
function linkify(doc: Document) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (URL_RE.test(n.nodeValue ?? '') && !n.parentElement?.closest('a, style, title')) nodes.push(n as Text);
    URL_RE.lastIndex = 0;
  }
  for (const node of nodes) {
    const text = node.nodeValue!;
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(URL_RE)) {
      frag.append(text.slice(last, m.index));
      const a = doc.createElement('a');
      a.setAttribute('href', m[0]);
      a.textContent = m[0];
      frag.append(a);
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

function clean(html: string, remoteImages: boolean) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll(REMOVE).forEach((el) => el.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src' || name === 'action' || name === 'formaction') && /^(javascript|vbscript|data:text\/html)/.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
  }
  // A remote image the CSP blocks would show as a broken icon: drop it until the user loads
  // images (MailFlow's own proxied /api URLs and inline data: images stay).
  if (!remoteImages) {
    for (const img of doc.querySelectorAll('img')) if (/^(https?:)?\/\//i.test(img.getAttribute('src') ?? '')) img.remove();
  }
  linkify(doc);
  for (const a of doc.querySelectorAll('a[href]')) {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }
  // Keep the mail's own <style> blocks (head) and its body content.
  const styles = [...doc.head.querySelectorAll('style')].map((s) => s.outerHTML).join('');
  return styles + doc.body.innerHTML;
}

export function prepareBody(body: Body, opts: { remoteImages: boolean; dark: boolean }): string {
  const isPlain = !body.html;
  const darkCss = !isPlain ? body.darkCss ?? null : null;
  const dark = opts.dark && (isPlain || !!darkCss);
  // Mail brings its own margins; extra padding only for the light paper card a non-dark
  // mail sits on in dark mode, so its text does not touch the card's edge.
  const paper = opts.dark && !dark;
  const content = isPlain ? `<pre class="plain">${escape(body.text ?? '')}</pre>` : body.html!;
  const base = `
    :root { color-scheme: ${dark ? 'dark' : 'light'}; }
    html, body { margin: 0; }
    body { font-family: ${FONT}; font-size: 14px; line-height: 1.5; color: ${dark ? '#f5f5f7' : '#1d1d1f'};
      background: ${dark ? 'transparent' : '#ffffff'}; padding: ${paper ? '16px' : '0'}; overflow-wrap: anywhere; }
    a { color: ${dark ? '#0a84ff' : '#007aff'}; }
    img { max-width: 100%; height: auto; }
    pre.plain { font: inherit; white-space: pre-wrap; margin: 0; }
    blockquote { margin: 0 0 0 0.5em; padding-left: 0.75em; border-left: 2px solid ${dark ? '#48484a' : '#d1d1d6'}; color: ${dark ? '#a1a1a6' : '#6e6e73'}; }`;
  // The document is built as a string; clean() runs over the whole of it so nothing in the
  // mail can slip a tag past the head we add.
  const cleaned = clean(content, opts.remoteImages);
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${csp(opts.remoteImages)}"><meta charset="utf-8"><style>${base}</style>${dark && darkCss ? `<style>${darkCss}</style>` : ''}</head><body>${cleaned}</body></html>`;
}
