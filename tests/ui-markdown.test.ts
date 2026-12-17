import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/ui/markdown';
import { sanitizeHtml, esc } from '../src/ui/dom';

const frag = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('markdown', () => {
  it('escapes raw HTML', () => {
    const out = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)> & "q"');
    const d = frag(out);
    expect(d.querySelector('script')).toBeNull();
    expect(d.querySelector('img')).toBeNull();
    expect(d.textContent).toContain('<script>alert(1)</script>');
    expect(out).toContain('&lt;img');
  });
  it('drops javascript: links but keeps safe ones', () => {
    const d = frag(renderMarkdown('[a](javascript:alert(1)) [b](https://example.com) [c](JaVaScRiPt:x)'));
    const links = Array.from(d.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com']);
    expect(links[0].getAttribute('rel')).toContain('noopener');
  });
  it('does not let quotes break out of attributes', () => {
    const d = frag(renderMarkdown('[x](https://e.com/"onmouseover="alert(1))'));
    for (const a of Array.from(d.querySelectorAll('a'))) expect(a.getAttribute('onmouseover')).toBeNull();
  });
  it('renders the supported constructs', () => {
    const d = frag(renderMarkdown('# H\n\n**b** *i* `c<d>` ~~s~~\n\n- one\n- [x] two\n\n1. a\n2. b\n\n> quote\n\n```js\nlet x = "<b>";\n```\n\n---'));
    expect(d.querySelector('h1')?.textContent).toBe('H');
    expect(d.querySelector('strong')?.textContent).toBe('b');
    expect(d.querySelector('em')?.textContent).toBe('i');
    expect(d.querySelector('code')?.textContent).toBe('c<d>');
    expect(d.querySelector('del')?.textContent).toBe('s');
    expect(d.querySelectorAll('ul li').length).toBe(2);
    expect(d.querySelector('input[type=checkbox]')?.hasAttribute('checked')).toBe(true);
    expect(d.querySelectorAll('ol li').length).toBe(2);
    expect(d.querySelector('blockquote')?.textContent).toContain('quote');
    expect(d.querySelector('pre code')?.textContent).toBe('let x = "<b>";');
    expect(d.querySelector('pre b')).toBeNull();
    expect(d.querySelector('hr')).toBeTruthy();
  });
  it('sanitizeHtml strips scripts and handlers from module HTML', () => {
    const d = frag(sanitizeHtml('<p onclick="x()">hi<script>bad()</script><a href="javascript:x">l</a><iframe src="x"></iframe></p>'));
    expect(d.querySelector('script, iframe')).toBeNull();
    expect(d.querySelector('p')!.getAttribute('onclick')).toBeNull();
    expect(d.querySelector('a')!.getAttribute('href')).toBeNull();
    expect(esc('<"&\'>')).toBe('&lt;&quot;&amp;&#39;&gt;');
  });
});
