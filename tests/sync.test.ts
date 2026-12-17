// @ts-nocheck -- node built-ins are untyped here (no @types/node); this file runs under vitest only
// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore -- jsdom ships no types here
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(__dirname, '..');
const IDS = [
  'intro-to-ai', 'foundations-of-computing', 'practical-programming', 'programming-language-design',
  'operating-systems', 'cryptography', 'software-measurement-and-testing', 'compilers-and-formal-languages',
];

let out = '';
let catalog: any;
let elapsed = 0;

beforeAll(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-sync-'));
  const t = Date.now();
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-modules.mjs'), '--out', out, '--quiet'], { stdio: 'inherit' });
  elapsed = Date.now() - t;
  catalog = JSON.parse(fs.readFileSync(path.join(out, 'catalog.json'), 'utf8'));
}, 120_000);

describe('sync-modules', () => {
  it('finishes well under a minute', () => {
    expect(elapsed).toBeLessThan(60_000);
  });

  it('writes all 8 modules with the bridge injected before the last </body>', () => {
    expect(catalog.modules.map((m: any) => m.id).sort()).toEqual([...IDS].sort());
    expect(typeof catalog.generatedAt).toBe('string');
    for (const id of IDS) {
      const html = fs.readFileSync(path.join(out, 'modules', id + '.html'), 'utf8');
      const tag = '<script src="../bridge.js"></script>';
      expect(html.split(tag).length - 1).toBe(1);
      const last = html.toLowerCase().lastIndexOf('</body>');
      expect(html.lastIndexOf(tag)).toBeLessThan(last);
      expect(html.slice(html.lastIndexOf(tag) + tag.length, last).trim()).toBe('');
    }
    expect(fs.existsSync(path.join(out, 'bridge.js'))).toBe(true);
  });

  it('gives every module sections, tools, quiz topics and search chunks of the right shape', () => {
    for (const m of catalog.modules) {
      expect(m.file).toBe(`modules/${m.id}.html`);
      expect(m.title.length).toBeGreaterThan(2);
      expect(m.year === null || typeof m.year === 'number').toBe(true);
      expect(m.sections.length).toBeGreaterThan(0);
      expect(m.tools.length).toBeGreaterThan(0);
      expect(m.quizTopics.length).toBeGreaterThan(0);
      expect(m.search.length).toBeGreaterThan(0);
      const sids = new Set(m.sections.map((s: any) => s.id));
      for (const s of m.sections) {
        expect(['topic', 'cram', 'practice', 'start']).toContain(s.kind);
        expect(s.title).toBeTruthy();
      }
      for (const t of m.tools) { expect(sids.has(t.section)).toBe(true); expect(t.title).toBeTruthy(); expect(t.id).toBeTruthy(); }
      for (const q of m.quizTopics) { expect(q.key).toBeTruthy(); expect(q.label).toBeTruthy(); expect(q.count).toBeGreaterThan(0); }
      for (const c of m.search) {
        expect(sids.has(c.section)).toBe(true);
        expect(c.text.length).toBeGreaterThan(0);
        expect(c.text.length).toBeLessThanOrEqual(600);
        expect(typeof c.heading).toBe('string');
        expect(c.anchor === null || typeof c.anchor === 'string').toBe(true);
      }
    }
    const years = Object.fromEntries(catalog.modules.map((m: any) => [m.id, m.year]));
    expect(years['cryptography']).toBe(3);
    expect(years['operating-systems']).toBe(2);
  });

  it('search anchors point at real ids in the page', () => {
    const m = catalog.modules.find((x: any) => x.id === 'cryptography');
    const html = fs.readFileSync(path.join(out, 'modules', 'cryptography.html'), 'utf8');
    const anchors = new Set(m.search.map((c: any) => c.anchor).filter(Boolean));
    expect(anchors.size).toBeGreaterThan(5);
    for (const a of anchors) expect(html.includes(`id="${a}"`)).toBe(true);
  });

  it('cryptography quiz topic counts match the page\'s own QZ_GEN', () => {
    const html = fs.readFileSync(path.join(out, 'modules', 'cryptography.html'), 'utf8')
      .replace('<script src="../bridge.js"></script>', '');
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', url: 'http://localhost/modules/cryptography.html',
      virtualConsole: new VirtualConsole(),
      beforeParse(w: any) {
        const add = w.document.addEventListener.bind(w.document);
        w.document.addEventListener = (t: string, f: any, o: any) => (t === 'DOMContentLoaded' ? undefined : add(t, f, o));
      },
    });
    const gens: any[] = dom.window.QZ_GEN;
    const m = catalog.modules.find((x: any) => x.id === 'cryptography');
    const total = m.quizTopics.reduce((s: number, q: any) => s + q.count, 0);
    expect(total).toBe(gens.length);
    for (const q of m.quizTopics) expect(q.count).toBe(gens.filter(g => g.topic === q.key).length);
    dom.window.close();
  }, 60_000);
});
