import { describe, it, expect } from 'vitest';
import { buildIndex, search, tokenize, stem, makeSnippet, escapeHtml, parseQuery } from '../src/core/search';
import type { Catalog } from '../src/core/types';

const catalog: Catalog = {
  generatedAt: '',
  modules: [
    {
      id: 'crypto', title: 'Cryptography', year: 3, file: 'modules/crypto.html',
      sections: [{ id: 'topic1', title: 'Modular Arithmetic', kind: 'topic' }, { id: 'topic2', title: 'Block Ciphers', kind: 'topic' }],
      tools: [{ id: 'modpow', section: 'topic1', title: 'Modular exponentiation calculator' }],
      quizTopics: [],
      search: [
        { section: 'topic1', heading: 'Inverses', anchor: 'inv', text: 'An inverse exists exactly when gcd(a, n) = 1. Use the extended Euclidean algorithm.' },
        { section: 'topic2', heading: 'Modes', anchor: null, text: 'CBC mode chains blocks; ECB leaks patterns. <script>alert(1)</script> & friends.' },
        { section: 'topic2', heading: 'Padding', anchor: 'pad', text: 'Ciphers need padding. The block cipher pads the final block. Block and cipher far apart: cipher x x x x x x block.' },
      ],
    },
    {
      id: 'cfl', title: 'Compilers', year: 3, file: 'modules/cfl.html',
      sections: [{ id: 'topic1', title: 'Regular Expressions', kind: 'topic' }],
      tools: [],
      quizTopics: [],
      search: [
        { section: 'topic1', heading: 'Derivatives', anchor: 'der', text: 'Brzozowski derivatives of regular expressions decide matching. Queries about regexes are common.' },
      ],
    },
  ],
};
const idx = buildIndex(catalog);

describe('tokenize / stem', () => {
  it('lowercases, strips punctuation, stems plurals', () => {
    expect(tokenize('Block-Ciphers, CBC; gcd(a,n)!')).toEqual(['block', 'cipher', 'cbc', 'gcd', 'a', 'n']);
    expect(stem('queries')).toBe('query');
    expect(stem('boxes')).toBe('box');
    expect(stem('class')).toBe('class');
    expect(stem('status')).toBe('status');
    expect(stem('analysis')).toBe('analysis');
    expect(stem('gcds')).toBe('gcd');
    expect(stem('is')).toBe('is');
  });
  it('drops stopwords when content words exist', () => {
    expect(parseQuery('the block cipher ').terms).toEqual(['block', 'cipher']);
    expect(parseQuery('the').terms).toEqual(['the']);
  });
});

describe('search', () => {
  it('title outranks heading outranks text', () => {
    const r = search(idx, 'cipher ');
    expect(r[0]).toMatchObject({ kind: 'section', section: 'topic2', title: 'Block Ciphers' });
    expect(r.some((x) => x.kind === 'text' && x.anchor === 'pad')).toBe(true);
  });
  it('AND semantics', () => {
    expect(search(idx, 'cbc ecb ').length).toBe(1);
    expect(search(idx, 'cbc gcd ')).toEqual([]);
    expect(search(idx, 'nonexistentword')).toEqual([]);
    expect(search(idx, '   ')).toEqual([]);
  });
  it('prefix matching on the last token only', () => {
    expect(search(idx, 'brzo')[0]).toMatchObject({ module: 'cfl', anchor: 'der' });
    expect(search(idx, 'brzo derivative').length).toBe(0); // "brzo" is not last → exact only
    expect(search(idx, 'regular expr')[0].module).toBe('cfl');
    expect(search(idx, 'expon')[0]).toMatchObject({ kind: 'tool', tool: 'modpow', section: 'topic1' });
  });
  it('plural query matches singular text and vice versa', () => {
    expect(search(idx, 'inverses ').map((r) => r.anchor)).toContain('inv');
    expect(search(idx, 'query ').map((r) => r.anchor)).toContain('der');
  });
  it('exact term beats prefix completion', () => {
    const r = search(idx, 'mode');
    expect(r[0].anchor).toBe(null); // the "Modes" chunk (heading exact) ...
    expect(r[0].title).toBe('Modes');
  });
  it('proximity bonus ranks adjacent terms higher', () => {
    const extra: Catalog = { generatedAt: '', modules: [{ ...catalog.modules[0], sections: [], tools: [], search: [
      { section: 's', heading: '', anchor: 'far', text: 'block one two three four five six seven eight cipher' },
      { section: 's', heading: '', anchor: 'near', text: 'a block cipher here and nothing else to see' },
    ] }] };
    const r = search(buildIndex(extra), 'block cipher ');
    expect(r.map((x) => x.anchor)).toEqual(['near', 'far']);
    expect(r[0].score).toBeGreaterThan(r[1].score);
  });
  it('snippets are escaped and marked', () => {
    const r = search(idx, 'ecb ');
    expect(r[0].snippet).toContain('<mark>ECB</mark>');
    expect(r[0].snippet).toContain('&lt;script&gt;');
    expect(r[0].snippet).not.toContain('<script>');
    expect(r[0].snippet).toContain('&amp; friends');
  });
  it('limit', () => {
    expect(search(idx, 'a', 1).length).toBe(1);
  });
  it('is fast on ~10k chunks', () => {
    const words = 'alpha beta gamma delta epsilon zeta theta lambda sigma omega cipher block stream hash key nonce prime group field ring'.split(' ');
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const search10k = Array.from({ length: 10_000 }, (_, i) => ({
      section: `s${i % 50}`, heading: `${words[i % words.length]} heading`, anchor: null,
      text: Array.from({ length: 80 }, () => words[Math.floor(rnd() * words.length)] + (rnd() < 0.3 ? 's' : '')).join(' ') + ` uniq${i}`,
    }));
    const big: Catalog = { generatedAt: '', modules: [{ id: 'big', title: 'Big', year: null, file: '', sections: [], tools: [], quizTopics: [], search: search10k }] };
    const t0 = performance.now();
    const bi = buildIndex(big);
    const t1 = performance.now();
    for (const q of ['cipher block', 'prime fi', 'uniq123', 'hash key nonce', 'a']) search(bi, q);
    const t2 = performance.now();
    expect(search(bi, 'uniq1234')[0].snippet).toContain('<mark>uniq1234</mark>');
    expect(t1 - t0).toBeLessThan(5000);
    expect((t2 - t1) / 5).toBeLessThan(250);
  });
});

describe('makeSnippet', () => {
  it('windows long text around the first hit', () => {
    const text = 'x '.repeat(300) + 'target word here ' + 'y '.repeat(300);
    const s = makeSnippet(text, new Set(['target']));
    expect(s.startsWith('… ')).toBe(true);
    expect(s.endsWith(' …')).toBe(true);
    expect(s).toContain('<mark>target</mark>');
    expect(s.length).toBeLessThan(260);
  });
  it('escapeHtml', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
