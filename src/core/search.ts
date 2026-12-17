/**
 * Full-text search over the catalog: inverted index with per-field weights (title 5, heading 3, text 1),
 * plural-s stemming, AND semantics, prefix matching on the last query token, proximity bonus, HTML-safe
 * snippets with <mark>. Designed for ~10k chunks: query cost is proportional to the postings touched.
 */
import type { Catalog, SearchResult } from './types';

export const FIELD_WEIGHT = { title: 5, heading: 3, text: 1 } as const;
type Field = keyof typeof FIELD_WEIGHT;
const FIELD_OFFSET: Record<Field, number> = { title: 0, heading: 10_000, text: 20_000 };
const FIELDS: Field[] = ['title', 'heading', 'text'];

const TOKEN_RE = /[\p{L}\p{N}]+/gu;

/** Simple English stemming: plural s only. */
export function stem(w: string): string {
  if (w.length <= 3 || /\d/.test(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(?:ss|sh|ch|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

/** Lowercase, strip punctuation (anything not a letter/digit), stem. */
export function tokenize(s: string): string[] {
  const out: string[] = [];
  for (const m of s.toLowerCase().matchAll(TOKEN_RE)) out.push(stem(m[0]));
  return out;
}

const STOP = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'to', 'in', 'is', 'on', 'for', 'by', 'with', 'what', 'how']);

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

interface Doc {
  module: string;
  section: string;
  anchor: string | null;
  kind: SearchResult['kind'];
  tool?: string;
  title: string;
  sectionTitle: string;
  moduleTitle: string;
  fields: Record<Field, string>;
  snippetSource: string;
}

interface Posting { doc: number; w: number; pos: number[]; }

export interface SearchIndex {
  docs: Doc[];
  postings: Map<string, Posting[]>;
  terms: string[]; // sorted, for prefix range lookups
}

export function buildIndex(catalog: Catalog): SearchIndex {
  const docs: Doc[] = [];
  for (const m of catalog.modules) {
    const secTitle = new Map(m.sections.map((s) => [s.id, s.title]));
    for (const s of m.sections) {
      docs.push({ module: m.id, section: s.id, anchor: null, kind: 'section', title: s.title, sectionTitle: s.title, moduleTitle: m.title,
        fields: { title: s.title, heading: m.title, text: '' }, snippetSource: m.title });
    }
    for (const t of m.tools) {
      const st = secTitle.get(t.section) ?? t.section;
      docs.push({ module: m.id, section: t.section, anchor: null, kind: 'tool', tool: t.id, title: t.title, sectionTitle: st, moduleTitle: m.title,
        fields: { title: t.title, heading: st, text: '' }, snippetSource: `Tool in ${st}` });
    }
    for (const c of m.search) {
      const st = secTitle.get(c.section) ?? c.section;
      docs.push({ module: m.id, section: c.section, anchor: c.anchor, kind: 'text', title: c.heading || st, sectionTitle: st, moduleTitle: m.title,
        fields: { title: '', heading: c.heading, text: c.text }, snippetSource: c.text || c.heading });
    }
  }
  const postings = new Map<string, Posting[]>();
  docs.forEach((d, di) => {
    const local = new Map<string, Posting>();
    for (const f of FIELDS) {
      const toks = tokenize(d.fields[f]);
      const fw = FIELD_WEIGHT[f];
      const seenInField = new Set<string>();
      toks.forEach((t, i) => {
        let p = local.get(t);
        if (!p) { p = { doc: di, w: 0, pos: [] }; local.set(t, p); }
        // Field weight once per field, plus a small tf bonus for repeated text occurrences (capped).
        if (!seenInField.has(t)) { p.w += fw; seenInField.add(t); }
        else if (f === 'text' && p.pos.length < 4) p.w += 0.25;
        p.pos.push(FIELD_OFFSET[f] + i);
      });
    }
    for (const [t, p] of local) {
      let l = postings.get(t);
      if (!l) postings.set(t, (l = []));
      l.push(p);
    }
  });
  const terms = [...postings.keys()].sort();
  return { docs, postings, terms };
}

function lowerBound(arr: string[], x: string): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Index terms starting with prefix (sorted). */
export function prefixTerms(index: SearchIndex, prefix: string, max = 200): string[] {
  const out: string[] = [];
  for (let i = lowerBound(index.terms, prefix); i < index.terms.length && out.length < max && index.terms[i].startsWith(prefix); i++) out.push(index.terms[i]);
  return out;
}

interface Hit { w: number; pos: number[]; }

/** Smallest window (in token positions) that contains one position from each list. */
function minSpan(lists: number[][]): number {
  const k = lists.length;
  const idx = new Array(k).fill(0);
  let best = Infinity;
  for (;;) {
    let lo = Infinity, hi = -Infinity, loI = -1;
    for (let i = 0; i < k; i++) {
      const v = lists[i][idx[i]];
      if (v < lo) { lo = v; loI = i; }
      if (v > hi) hi = v;
    }
    if (hi - lo < best) best = hi - lo;
    idx[loI]++;
    if (idx[loI] >= lists[loI].length) return best;
  }
}

export interface ParsedQuery { terms: string[]; lastIsPrefix: boolean; }

export function parseQuery(q: string): ParsedQuery {
  let terms = tokenize(q);
  const content = terms.filter((t) => !STOP.has(t));
  if (content.length) {
    // keep the trailing token even if it looks like a stopword (user may still be typing "the" → "theorem")
    const last = terms[terms.length - 1];
    terms = content;
    if (STOP.has(last) && /[\p{L}\p{N}]$/u.test(q)) terms = [...content, last];
  }
  return { terms: [...new Set(terms)], lastIsPrefix: /[\p{L}\p{N}]$/u.test(q) };
}

export function search(index: SearchIndex, query: string, limit = 30): SearchResult[] {
  const { terms, lastIsPrefix } = parseQuery(query);
  if (!terms.length) return [];
  // per query term: doc -> best hit
  const perTerm: Map<number, Hit>[] = [];
  const matchedTerms = new Set<string>();
  for (let qi = 0; qi < terms.length; qi++) {
    const qt = terms[qi];
    const isLast = qi === terms.length - 1;
    const cands = isLast && lastIsPrefix ? prefixTerms(index, qt) : index.postings.has(qt) ? [qt] : [];
    const m = new Map<number, Hit>();
    for (const t of cands) {
      matchedTerms.add(t);
      const factor = t === qt ? 1 : 0.7; // exact beats prefix completion
      for (const p of index.postings.get(t)!) {
        const w = p.w * factor;
        const h = m.get(p.doc);
        if (!h) m.set(p.doc, { w, pos: p.pos.slice() });
        else { if (w > h.w) h.w = w; h.pos.push(...p.pos); }
      }
    }
    if (!m.size) return [];
    perTerm.push(m);
  }
  // AND: iterate the smallest posting map
  let smallest = 0;
  perTerm.forEach((m, i) => { if (m.size < perTerm[smallest].size) smallest = i; });
  const scored: { doc: number; score: number }[] = [];
  for (const di of perTerm[smallest].keys()) {
    let score = 0;
    const lists: number[][] = [];
    let ok = true;
    for (const m of perTerm) {
      const h = m.get(di);
      if (!h) { ok = false; break; }
      score += h.w;
      lists.push(h.pos.sort((a, b) => a - b));
    }
    if (!ok) continue;
    if (lists.length > 1) {
      const span = minSpan(lists);
      const slack = span - (lists.length - 1);
      if (span < 10_000) score += Math.max(0, 3 - slack * 0.5); // same field: up to +3 when adjacent
    }
    // slight preference for section/tool docs over long text chunks at equal score
    if (index.docs[di].kind !== 'text') score += 0.1;
    scored.push({ doc: di, score });
  }
  scored.sort((a, b) => b.score - a.score || a.doc - b.doc);
  return scored.slice(0, limit).map(({ doc, score }) => {
    const d = index.docs[doc];
    return {
      module: d.module, section: d.section, anchor: d.anchor, title: d.title, sectionTitle: d.sectionTitle, moduleTitle: d.moduleTitle,
      snippet: makeSnippet(d.snippetSource, matchedTerms), score, kind: d.kind, ...(d.tool ? { tool: d.tool } : {}),
    };
  });
}

/** Escape text and wrap tokens whose stem is in `terms` with <mark>. Window of ~`width` chars around the first hit. */
export function makeSnippet(text: string, terms: Set<string> | string[], width = 180): string {
  const set = terms instanceof Set ? terms : new Set(terms);
  const toks = [...text.matchAll(TOKEN_RE)].map((m) => ({ start: m.index!, end: m.index! + m[0].length, hit: set.has(stem(m[0].toLowerCase())) }));
  const first = toks.find((t) => t.hit);
  let from = 0, to = text.length;
  if (text.length > width) {
    from = first ? Math.max(0, first.start - Math.floor(width / 3)) : 0;
    to = Math.min(text.length, from + width);
    if (to - from < width) from = Math.max(0, to - width);
    // don't cut words
    if (from > 0) { const t = toks.find((x) => x.start >= from); if (t && t.start - from < 20) from = t.start; }
    if (to < text.length) { const t = [...toks].reverse().find((x) => x.end <= to); if (t && to - t.end < 20) to = t.end; }
  }
  let out = from > 0 ? '… ' : '';
  let cur = from;
  for (const t of toks) {
    if (t.start < from || t.end > to || !t.hit) continue;
    out += escapeHtml(text.slice(cur, t.start)) + '<mark>' + escapeHtml(text.slice(t.start, t.end)) + '</mark>';
    cur = t.end;
  }
  out += escapeHtml(text.slice(cur, to));
  if (to < text.length) out += ' …';
  return out;
}
