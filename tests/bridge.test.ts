// @ts-nocheck -- node built-ins are untyped here (no @types/node); this file runs under vitest only
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore -- jsdom ships no types here
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(__dirname, '..');
// The module under test: the first synced module with quiz generators and a practice tab.
let MOD = '';
let T1 = '';     // a topic section with a text-input tool
let T2 = '';     // another topic section (for goto)
const TAG = '<script src="../bridge.js"></script>';

type Msg = Record<string, any>;
let dom: any;
let win: any;
const sent: Msg[] = [];

function send(data: Msg) {
  win.dispatchEvent(new win.MessageEvent('message', { data: { source: 'studykit-app', ...data } }));
}
const last = (type: string) => [...sent].reverse().find(m => m.type === type);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function load(html: string, parent: any) {
  return new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: `http://localhost/modules/${MOD}.html`,
    virtualConsole: new VirtualConsole(),
    beforeParse(w: any) {
      if (parent) Object.defineProperty(w, 'parent', { value: parent, configurable: true });
      w.scrollTo = () => {};
    },
  });
}

let instrumented = '';

beforeAll(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-bridge-'));
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-modules.mjs'), '--out', out, '--quiet']);
  const catalog = JSON.parse(fs.readFileSync(path.join(out, 'catalog.json'), 'utf8'));
  const mod = catalog.modules.find((m: any) => m.quizTopics.length > 0 && m.sections.some((s: any) => s.id === 'practice'));
  expect(mod).toBeTruthy();
  MOD = mod.id;
  const html = fs.readFileSync(path.join(out, 'modules', MOD + '.html'), 'utf8');
  expect(html.includes(TAG)).toBe(true);
  // Inline the real bridge where the tag points, so no resource loading is needed.
  const bridge = fs.readFileSync(path.join(ROOT, 'public', 'bridge.js'), 'utf8');
  instrumented = html.replace(TAG, () => '<script>' + bridge + '</script>');
  const fakeParent = { postMessage: (m: Msg) => sent.push(JSON.parse(JSON.stringify(m))) };
  dom = load(instrumented, fakeParent);
  win = dom.window;
  await sleep(100);
  const topics = mod.sections.filter((s: any) => s.kind === 'topic').map((s: any) => s.id);
  const field = (id: string) => win.document.querySelector(`#${id} .tool[data-run] input[type="text"], #${id} .tool[data-run] textarea`);
  T1 = topics.find((id: string) => field(id)) || topics[0];
  T2 = topics.find((id: string) => id !== T1) || T1;
}, 120_000);

afterAll(() => { try { win.close(); } catch { /* ignore */ } });

describe('bridge.js in a real module', () => {
  it('posts ready once booted', () => {
    const r = last('ready');
    expect(r).toBeTruthy();
    expect(r!.source).toBe('studykit');
    expect(r!.module).toBe(MOD);
    expect(sent.filter(m => m.type === 'ready').length).toBe(1);
  });

  it('posts section when showSection runs', () => {
    win.showSection(T1);
    expect(last('section')).toMatchObject({ source: 'studykit', module: MOD, section: T1 });
  });

  it('reports a practice-tab answer with the right ok, keeping the original behaviour', () => {
    win.showSection('practice');
    win.qzNext();
    const q = win.eval('qzCur');
    const before = win.eval('qzScore.total');
    win.qzSubmit(String(q.answer));
    const m = last('quiz')!;
    expect(m).toMatchObject({ module: MOD, ok: true, given: String(q.answer), answer: String(q.answer) });
    expect(m.topicKey).toBe(q.__key);
    expect(win.QZ_GEN.some((g: any) => g.topic === m.topicKey)).toBe(true);
    expect(typeof m.prompt).toBe('string');
    expect(win.eval('qzScore.total')).toBe(before + 1);       // original still scored it
    expect(win.document.getElementById('qz-output').innerHTML).toContain('Correct');

    const n = sent.length;
    win.qzSubmit('again');                                   // already answered: no new report
    expect(sent.length).toBe(n);

    win.qzNext();
    win.qzSubmit('definitely not the answer ###');
    expect(last('quiz')!.ok).toBe(false);

    win.qzNext();
    win.qzReveal();
    expect(last('quiz')).toMatchObject({ ok: false, given: '' });
  });

  it('exam:make returns n items without answers', () => {
    send({ type: 'exam:make', reqId: 'r1', topics: 'all', n: 12 });
    const made = last('exam:made')!;
    expect(made.reqId).toBe('r1');
    expect(made.items).toHaveLength(12);
    for (const it of made.items) {
      expect(it.module).toBe(MOD);
      expect(['choice', 'text']).toContain(it.kind);
      expect(it.prompt).toBeTruthy();
      expect(it).not.toHaveProperty('answer');
      expect(it).not.toHaveProperty('explain');
      expect(it).not.toHaveProperty('check');
      if (it.kind === 'choice') expect(Array.isArray(it.choices)).toBe(true);
    }
    expect(new Set(made.items.map((i: any) => i.id)).size).toBe(12);
  });

  it('exam:make honours the topic filter', () => {
    const key = win.QZ_GEN[0].topic;
    send({ type: 'exam:make', reqId: 'r2', topics: [key], n: 5 });
    const made = last('exam:made')!;
    expect(made.items.length).toBe(5);
    for (const it of made.items) expect(it.topicKey).toBe(key);
    send({ type: 'exam:make', reqId: 'r3', topics: ['no-such-topic'], n: 5 });
    expect(last('exam:made')).toMatchObject({ reqId: 'r3', items: [] });
  });

  it('exam:check marks right answers ok and wrong ones not', () => {
    send({ type: 'exam:make', reqId: 'm', topics: 'all', n: 20 });
    const items = last('exam:made')!.items;
    const B = win.__studykitBridge;
    expect(Object.isFrozen(B)).toBe(true);
    const right = items.map((i: any) => ({ id: i.id, given: B.peek(i.id).answer }));
    send({ type: 'exam:check', reqId: 'c1', answers: right });
    const res = last('exam:checked')!;
    expect(res.reqId).toBe('c1');
    expect(res.results).toHaveLength(20);
    for (const r of res.results) { expect(r.ok).toBe(true); expect(r.answer).toBeTruthy(); }

    const wrong = items.map((i: any) => ({ id: i.id, given: 'zz wrong zz' }));
    wrong.push({ id: 'unknown-id', given: 'x' });
    send({ type: 'exam:check', reqId: 'c2', answers: wrong });
    const bad = last('exam:checked')!;
    expect(bad.results).toHaveLength(21);
    for (const r of bad.results) expect(r.ok).toBe(false);
  });

  it('theme sets the module\'s own data-theme', () => {
    send({ type: 'theme', theme: 'dark' });
    expect(win.document.documentElement.getAttribute('data-theme')).toBe('dark');
    send({ type: 'theme', theme: 'light' });
    expect(win.document.documentElement.getAttribute('data-theme')).toBe('light');
    send({ type: 'theme', theme: 'purple' });
    expect(win.document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('goto opens the section', () => {
    send({ type: 'goto', section: T2, anchor: 'nope' });
    expect(win.eval('NAV.current')).toBe(T2);
    expect(last('section')!.section).toBe(T2);
  });

  it('ignores foreign messages and junk without throwing', () => {
    const n = sent.length;
    win.dispatchEvent(new win.MessageEvent('message', { data: { type: 'exam:make', reqId: 'x', n: 3 } }));
    win.dispatchEvent(new win.MessageEvent('message', { data: null }));
    win.dispatchEvent(new win.MessageEvent('message', { data: 'hello' }));
    send({ type: 'exam:check', reqId: 'j', answers: 'nope' });
    expect(sent.length).toBe(n + 1);
    expect(last('exam:checked')).toMatchObject({ reqId: 'j', results: [] });
  });

  it('reports a tool once, debounced, after input', async () => {
    const field = win.document.querySelector(`#${T1} .tool[data-run] input[type="text"], #${T1} .tool[data-run] textarea`);
    expect(field).toBeTruthy();
    const name = field.closest('.tool').getAttribute('data-run');
    const n = sent.filter(m => m.type === 'tool').length;
    for (let i = 0; i < 5; i++) field.dispatchEvent(new win.Event('input', { bubbles: true }));
    await sleep(900);
    const tools = sent.filter(m => m.type === 'tool');
    expect(tools.length).toBe(n + 1);
    expect(tools[tools.length - 1]).toMatchObject({ module: MOD, tool: name });
  });

  it('does nothing when the page is not framed', async () => {
    const solo = load(instrumented, null);
    await sleep(50);
    expect(solo.window.parent).toBe(solo.window);
    expect(solo.window.__studykitBridge).toBeUndefined();
    solo.window.close();
  }, 30_000);
});
