import { describe, expect, it, vi } from 'vitest';
import { createEditor } from '../src/lib/editor';

function make(content: string) {
  const onUpdate = vi.fn();
  const el = document.createElement('div');
  document.body.appendChild(el);
  const ed = createEditor(el, { content, placeholder: 'Write…', onUpdate });
  return { ed, onUpdate };
}

describe('editor', () => {
  it('drops what the schema does not model', () => {
    const { ed } = make('<p onclick="x()">hi<script>alert(1)</script></p><style>p{}</style><form><input></form>');
    expect(ed.getHTML()).toBe('<p>hi</p>');
    ed.destroy();
  });

  it('keeps formatting the composer offers', () => {
    const { ed } = make(
      '<p><strong>b</strong> <em>i</em> <a href="https://x.com">l</a></p><ul><li><p>a</p></li></ul><blockquote><p>q</p></blockquote>',
    );
    const html = ed.getHTML();
    for (const tag of ['<strong>', '<em>', '<a ', 'href="https://x.com"', '<ul>', '<li>', '<blockquote>']) expect(html).toContain(tag);
    ed.destroy();
    const bad = make('<p><a href="javascript:alert(1)">x</a></p>');
    expect(bad.ed.getHTML()).not.toContain('javascript:');
    bad.ed.destroy();
  });

  it('reports user changes, not programmatic ones', () => {
    const { ed, onUpdate } = make('');
    ed.setContent('<p>hi</p>');
    expect(onUpdate).not.toHaveBeenCalled();
    ed.selectAll();
    ed.run('bold');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith('<p><strong>hi</strong></p>');
    ed.destroy();
  });

  it('setLink wraps a selection', () => {
    const { ed } = make('<p>hi</p>');
    ed.selectAll();
    ed.setLink('https://x.com');
    expect(ed.getHTML()).toContain('<a ');
    expect(ed.getHTML()).toContain('href="https://x.com"');
    expect(ed.getHTML()).toContain('>hi</a>');
    ed.setLink(null);
    expect(ed.getHTML()).toBe('<p>hi</p>');
    ed.destroy();
  });

  it('setLink with an empty selection inserts the address as text', () => {
    const { ed } = make('');
    ed.setLink('https://x.com');
    expect(ed.getHTML()).toMatch(/<a [^>]*href="https:\/\/x\.com"[^>]*>https:\/\/x\.com<\/a>/);
    ed.destroy();
  });

  it('setLink refuses javascript: addresses', () => {
    const { ed } = make('<p>hi</p>');
    ed.selectAll();
    ed.setLink('javascript:alert(1)');
    expect(ed.getHTML()).not.toContain('href');
    ed.destroy();
    const e2 = make('');
    e2.ed.setLink('javascript:alert(1)');
    expect(e2.ed.getHTML()).toBe('<p></p>');
    e2.ed.destroy();
  });
});
