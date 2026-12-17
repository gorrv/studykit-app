// A tiny, safe markdown renderer for notes. Everything is escaped first; only a known set of constructs is
// turned back into HTML: headings, paragraphs, bold, italic, strikethrough, inline code, fenced code blocks,
// unordered/ordered lists (one level), task boxes, blockquotes, horizontal rules and links (http, https,
// mailto, #anchors and relative paths only).
import { esc } from './dom';

function safeUrl(raw: string): string | null {
  // raw is already HTML-escaped; decode the entities we produced to inspect the scheme
  const url = raw.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const compact = url.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(compact);
  if (scheme && !['http', 'https', 'mailto'].includes(scheme[1])) return null;
  return esc(url);
}

/** Inline markdown on raw (unescaped) text. */
export function renderInline(src: string): string {
  // split out code spans first so their content is left alone
  const parts = src.split(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 3 === 0) out += inlineText(parts[i]);
    else if (i % 3 === 2) out += `<code>${esc(parts[i].trim() === '' ? parts[i] : parts[i].replace(/^ (.*) $/, '$1'))}</code>`;
  }
  return out;
}

function inlineText(s: string): string {
  let t = esc(s);
  // links [text](url)
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_m, text: string, url: string) => {
    const u = safeUrl(url);
    return u === null ? text : `<a href="${u}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });
  // bare autolinks
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_m, pre: string, url: string) => `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
  t = t.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*\w])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<em>$2</em>');
  t = t.replace(/(^|[^_\w])_(?=\S)([^_]*?\S)_(?![_\w])/g, '$1<em>$2</em>');
  t = t.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  return t;
}

/** Render a markdown document to safe HTML. */
export function renderMarkdown(src: string): string {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;
  let quote: string[] = [];

  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(renderInline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.type}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.type}>`); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${renderMarkdown(quote.join('\n'))}</blockquote>`); quote = []; } };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)\s*([\w+-]*)\s*$/.exec(line);
    if (fence) {
      flushAll();
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp('^\\s*' + fence[1] + '\\s*$').test(lines[i])) body.push(lines[i++]);
      const lang = fence[2] ? ` class="lang-${esc(fence[2])}"` : '';
      out.push(`<pre><code${lang}>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\s*>/.test(line)) { flushPara(); flushList(); quote.push(line.replace(/^\s*>\s?/, '')); continue; }
    flushQuote();
    if (/^\s*$/.test(line)) { flushPara(); flushList(); continue; }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) { flushAll(); out.push(`<h${h[1].length}>${renderInline(h[2])}</h${h[1].length}>`); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push('<hr>'); continue; }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (list && list.type !== type) flushList();
      if (!list) list = { type, items: [] };
      let text = (ul ?? ol)![1];
      const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
      if (task) {
        text = task[2];
        list.items.push(`<input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> ${renderInline(text)}`);
      } else list.items.push(renderInline(text));
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += ' ' + renderInline(line.trim()); continue; }
    flushList();
    para.push(line.trim());
  }
  flushAll();
  return out.join('\n');
}
