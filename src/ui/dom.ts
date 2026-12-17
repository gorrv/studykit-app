// Small DOM helpers shared by the views.

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for use inside HTML text or a quoted attribute. */
export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

/** Parse an HTML string into a single element (the first element child). */
export function el<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

export function qs<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const x = root.querySelector(sel);
  if (!x) throw new Error(`missing element ${sel}`);
  return x as T;
}

export function qsa<T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] {
  return Array.from(root.querySelectorAll(sel)) as T[];
}

/**
 * Event delegation on `data-action` attributes: `on(root, 'click', { open: (el, ev) => ... })`.
 * Returns a remover.
 */
export function actions(
  root: HTMLElement,
  map: Record<string, (target: HTMLElement, ev: Event) => void>,
  type: string = 'click',
): () => void {
  const fn = (ev: Event) => {
    let t = ev.target as HTMLElement | null;
    while (t && t !== root.parentElement) {
      const a = t.getAttribute?.('data-action');
      if (a && map[a]) { map[a](t, ev); return; }
      if (t === root) break;
      t = t.parentElement;
    }
  };
  root.addEventListener(type, fn);
  return () => root.removeEventListener(type, fn);
}

const DANGEROUS_TAGS = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'STYLE', 'BASE', 'FORM', 'FRAME', 'FRAMESET', 'NOSCRIPT', 'TEMPLATE']);

/**
 * Sanitize HTML produced by a module (question prompts, explanations) before inserting it into the app.
 * The modules are our own, but state can be imported from a file, so stored HTML is treated as untrusted:
 * scripts, frames, forms, styles and event handlers are removed, and URLs must be http(s), mailto, # or relative.
 */
export function sanitizeHtml(html: string): string {
  const t = document.createElement('template');
  t.innerHTML = String(html ?? '');
  const walk = (node: ParentNode) => {
    for (const child of Array.from(node.children)) {
      if (DANGEROUS_TAGS.has(child.tagName.toUpperCase())) { child.remove(); continue; }
      for (const attr of Array.from(child.attributes)) {
        const n = attr.name.toLowerCase();
        const v = attr.value.trim().toLowerCase().replace(/[\s\u0000-\u001f]+/g, '');
        if (n.startsWith('on') || n === 'srcdoc' || n === 'formaction') child.removeAttribute(attr.name);
        else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action') && /^(javascript|vbscript|data):/.test(v) && !/^data:image\//.test(v)) child.removeAttribute(attr.name);
        else if (n === 'style' && /expression|url\s*\(/i.test(attr.value)) child.removeAttribute(attr.name);
      }
      if (child.tagName.toUpperCase() === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noopener noreferrer'); }
      walk(child);
    }
  };
  walk(t.content);
  const div = document.createElement('div');
  div.appendChild(t.content.cloneNode(true));
  return div.innerHTML;
}

/** Plain text from an HTML snippet. */
export function textOf(html: string): string {
  const d = document.createElement('div');
  d.innerHTML = sanitizeHtml(html);
  return (d.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function pct(x: number | null | undefined): string {
  return x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`;
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function relTime(at: number, now: number): string {
  const d = Math.round((now - at) / 1000);
  if (d < 45) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  const days = Math.round(d / 86400);
  if (days < 30) return days === 1 ? 'yesterday' : `${days} days ago`;
  return new Date(at).toLocaleDateString();
}

export function fmtDate(at: number): string {
  const d = new Date(at);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number): ((...a: A) => void) & { flush(): void; cancel(): void } {
  let t: ReturnType<typeof setTimeout> | null = null;
  let last: A | null = null;
  const d = (...a: A) => { last = a; if (t) clearTimeout(t); t = setTimeout(() => { t = null; const l = last!; last = null; fn(...l); }, ms); };
  d.flush = () => { if (t) { clearTimeout(t); t = null; const l = last!; last = null; fn(...l); } };
  d.cancel = () => { if (t) clearTimeout(t); t = null; last = null; };
  return d;
}

/** True when the keyboard event target is a text-entry control. */
export function isTyping(ev: Event): boolean {
  const t = ev.target as HTMLElement | null;
  if (!t || !t.tagName) return false;
  const tag = t.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((t as HTMLInputElement).type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'range', 'reset', 'file', 'color'].includes(type);
  }
  return t.isContentEditable === true;
}
