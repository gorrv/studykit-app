#!/usr/bin/env node
/**
 * Copy the built StudyKit modules into public/modules/, inject the bridge, and
 * write public/catalog.json (schema: ARCHITECTURE.md → "catalog.json").
 *
 *   node scripts/sync-modules.mjs                    all modules → public/
 *   node scripts/sync-modules.mjs --out /tmp/x       write into another "public" dir
 *   node scripts/sync-modules.mjs cryptography       only modules whose id contains a filter
 *   node scripts/sync-modules.mjs --quiet
 *   node scripts/sync-modules.mjs --demo             force the bundled demo content (./content)
 *
 * Content sources, first match wins (catalog.json records which one as `source`):
 *   1. $STUDYKIT_DIR              any directory in the module format          → 'custom'
 *   2. ../studykit                the owner's own (private) modules, if present → 'private'
 *   3. ./content                  the bundled, original demo modules           → 'demo'
 * A source is a directory with build.js and/or dist/modules/*.html. If its dist/ is missing,
 * `node build.js` is run there (otherwise read-only: nothing in that directory is edited).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM, VirtualConsole } from 'jsdom';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE_TAG = '<script src="../bridge.js"></script>';
const MAX_CHUNK = 600;
const MIN_CHUNK = 20;

/* ---------------------------------------------------------------- args */
const argv = process.argv.slice(2);
let outDir = path.join(APP_ROOT, 'public');
let quiet = false;
let forceDemo = false;
const filters = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out') outDir = path.resolve(argv[++i]);
  else if (a === '--quiet') quiet = true;
  else if (a === '--demo') forceDemo = true;
  else if (!a.startsWith('-')) filters.push(a);
}
const log = (...m) => { if (!quiet) console.log(...m); };

/* ---------------------------------------------------------------- locate */
const DEMO_DIR = path.join(APP_ROOT, 'content');
const isSource = d => !!d && (fs.existsSync(path.join(d, 'build.js')) || fs.existsSync(path.join(d, 'dist', 'modules')));

/** Resolve the content directory: { dir, source: 'custom' | 'private' | 'demo' }. */
export function findSource({ demo = false, env = process.env } = {}) {
  const tried = [];
  if (!demo) {
    if (env.STUDYKIT_DIR) {
      const d = path.resolve(env.STUDYKIT_DIR);
      if (isSource(d)) return { dir: d, source: 'custom' };
      throw new Error('STUDYKIT_DIR=' + d + ' has neither build.js nor dist/modules');
    }
    const priv = path.resolve(APP_ROOT, '../studykit');
    tried.push(priv);
    if (isSource(priv)) return { dir: priv, source: 'private' };
  }
  tried.push(DEMO_DIR);
  if (isSource(DEMO_DIR)) return { dir: DEMO_DIR, source: 'demo' };
  throw new Error('no module content found; set STUDYKIT_DIR. Tried:\n  ' + tried.join('\n  '));
}

/* ---------------------------------------------------------------- helpers */
const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

export function injectBridge(html) {
  if (html.includes(BRIDGE_TAG)) return html;
  const i = html.toLowerCase().lastIndexOf('</body>');
  if (i < 0) return html + '\n' + BRIDGE_TAG + '\n';
  return html.slice(0, i) + BRIDGE_TAG + '\n' + html.slice(i);
}

function textOf(el) {
  // textContent, minus scripts/styles, with block boundaries kept as spaces.
  const clone = el.cloneNode(true);
  clone.querySelectorAll('script, style, svg, canvas').forEach(n => n.remove());
  clone.querySelectorAll('br, li, tr, td, th, div, p').forEach(n => n.append(' '));
  return norm(clone.textContent);
}

function splitChunk(text) {
  if (text.length <= MAX_CHUNK) return [text];
  const out = [];
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [text];
  let cur = '';
  for (let s of sentences) {
    s = s.trim();
    while (s.length > MAX_CHUNK) {            // a single monster "sentence"
      if (cur) { out.push(cur); cur = ''; }
      let cut = s.lastIndexOf(' ', MAX_CHUNK);
      if (cut < MAX_CHUNK / 2) cut = MAX_CHUNK;
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (!s) continue;
    if ((cur ? cur.length + 1 : 0) + s.length > MAX_CHUNK) { out.push(cur); cur = s; }
    else cur = cur ? cur + ' ' + s : s;
  }
  if (cur) out.push(cur);
  return out.filter(Boolean);
}

function sectionKind(id) {
  if (id === 'start') return 'start';
  if (id === 'cram') return 'cram';
  if (id === 'practice') return 'practice';
  return 'topic';
}

/* ---------------------------------------------------------------- years */
function readYears(skDir) {
  const years = {};
  try {
    const f = path.join(skDir, 'src', 'site', 'index.html');
    if (!fs.existsSync(f)) return years;
    const doc = new JSDOM(fs.readFileSync(f, 'utf8')).window.document;
    let year = null;
    for (const el of doc.querySelectorAll('.year h3, a[href^="modules/"]')) {
      if (el.tagName === 'H3') {
        const m = /(\d+)/.exec(el.textContent || '');
        year = m ? Number(m[1]) : null;
      } else {
        const m = /modules\/([^/.]+)\.html/.exec(el.getAttribute('href') || '');
        if (m && !(m[1] in years)) years[m[1]] = year;
      }
    }
  } catch (e) { /* year is optional */ }
  return years;
}

/* ---------------------------------------------------------------- static extraction */
function extractStatic(id, html) {
  const doc = new JSDOM(html).window.document;

  const bs = doc.querySelector('.brand-sub');
  let title = bs ? textOf(bs) : '';
  if (!title) title = norm(doc.querySelector('title')?.textContent).split(/\s+[—–-]\s+/)[0];
  if (!title) { const b = doc.querySelector('.brand'); title = (b && textOf(b)) || id; }

  const sections = [], tools = [], search = [];
  const seenTools = new Set();

  for (const sec of doc.querySelectorAll('.topic-section[id]')) {
    // Note: some sections carry a vestigial `hidden` attribute; they are linked from the
    // sidebar and shown by showSection (CSS .active wins), so they are included.
    const sid = sec.id;
    const h1 = norm(sec.querySelector('h1')?.textContent);
    const eyebrow = norm(sec.querySelector('.topic-eyebrow')?.textContent);
    const stitle = h1 || eyebrow || sid;
    sections.push({ id: sid, title: stitle, kind: sectionKind(sid) });

    for (const t of sec.querySelectorAll('.tool[data-run]')) {
      const run = t.getAttribute('data-run');
      if (!run || run === 'qzNext' || seenTools.has(run)) continue;   // qzNext = the self-test, reported as quiz
      seenTools.add(run);
      const tt = norm(t.querySelector('h3')?.textContent) || norm(t.querySelector('.tool-header')?.textContent) || run;
      tools.push({ id: run, section: sid, title: tt });
    }

    // Search chunks, in document order.
    let heading = stitle, anchor = null;
    const sub = norm(sec.querySelector('.topic-subtitle')?.textContent);
    if (sub.length >= MIN_CHUNK) search.push({ section: sid, heading, anchor, text: sub.slice(0, MAX_CHUNK) });

    const BLOCK = 'p, .callout, .tool-desc, caption, ul, ol';
    for (const el of sec.querySelectorAll('h2, h3, ' + BLOCK)) {
      const tool = el.closest('.tool');
      if (el.tagName === 'H2' || el.tagName === 'H3') {
        if (tool) continue;                              // tool titles are not section headings
        heading = norm(el.textContent) || heading;
        anchor = el.id || null;
        continue;
      }
      if (tool && !el.classList.contains('tool-desc')) continue;   // tool UI / output
      // Outer block wins: skip anything nested inside another chunk-block.
      const parentBlock = el.parentElement && el.parentElement.closest(BLOCK);
      if (parentBlock && sec.contains(parentBlock)) continue;
      if (el.closest('.topic-header')) continue;
      const text = textOf(el);
      if (text.length < MIN_CHUNK) continue;
      let h = heading, a = anchor;
      if (tool) { h = norm(tool.querySelector('h3')?.textContent) || heading; a = tool.id || anchor; }
      for (const piece of splitChunk(text)) search.push({ section: sid, heading: h, anchor: a, text: piece });
    }
  }
  return { title, sections, tools, search };
}

/* ---------------------------------------------------------------- quiz topics (scripted) */
function extractQuiz(html) {
  const vc = new VirtualConsole();          // swallow the page's console + jsdom "not implemented"
  let dom;
  try {
    dom = new JSDOM(html, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'http://localhost/modules/x.html',
      virtualConsole: vc,
      beforeParse(win) {
        // The quiz generators are registered while the script parses; the module's
        // boot (render every tool) is not needed here and is the slow part, so skip it.
        const add = win.document.addEventListener.bind(win.document);
        win.document.addEventListener = function (type, fn, opt) {
          if (type === 'DOMContentLoaded') return;
          return add(type, fn, opt);
        };
        win.scrollTo = () => {};
      },
    });
  } catch (e) {
    return { topics: [], error: String(e && e.message || e) };
  }
  const win = dom.window;
  let gens = null;
  try { gens = win.QZ_GEN || win.eval('typeof QZ_GEN !== "undefined" ? QZ_GEN : null'); } catch (e) { gens = null; }
  const topics = [];
  if (Array.isArray(gens)) {
    const byKey = new Map();
    for (const g of gens) {
      if (!g || typeof g.topic !== 'string') continue;
      let t = byKey.get(g.topic);
      if (!t) { t = { key: g.topic, label: null, count: 0 }; byKey.set(g.topic, t); topics.push(t); }
      t.count++;
      if (!t.label) {
        try { const q = g.make(); if (q && q.topic) t.label = norm(String(q.topic).replace(/<[^>]*>/g, '')); } catch (e) { /* try the next generator */ }
      }
    }
    for (const t of topics) if (!t.label) t.label = t.key;
  }
  try { win.close(); } catch (e) {}
  return { topics, total: Array.isArray(gens) ? gens.length : 0 };
}

/* ---------------------------------------------------------------- main */
function main() {
  const t0 = Date.now();
  const { dir: sk, source } = findSource({ demo: forceDemo });
  log(`content source: ${source} (${sk})`);
  const dist = path.join(sk, 'dist', 'modules');
  if (!fs.existsSync(dist) || !fs.readdirSync(dist).some(f => f.endsWith('.html'))) {
    log('dist/modules missing in ' + sk + ' — running node build.js there');
    execFileSync(process.execPath, [path.join(sk, 'build.js')], { cwd: sk, stdio: quiet ? 'ignore' : 'inherit' });
  }
  const years = readYears(sk);
  let files = fs.readdirSync(dist).filter(f => f.endsWith('.html')).sort();
  if (filters.length) files = files.filter(f => filters.some(x => f.includes(x)));

  const modOut = path.join(outDir, 'modules');
  fs.mkdirSync(modOut, { recursive: true });

  const modules = [];
  for (const f of files) {
    const id = f.replace(/\.html$/, '');
    const t1 = Date.now();
    const html = fs.readFileSync(path.join(dist, f), 'utf8');
    fs.writeFileSync(path.join(modOut, f), injectBridge(html));
    const st = extractStatic(id, html);
    const qz = extractQuiz(html);
    modules.push({
      id, title: st.title, year: id in years ? years[id] : null, file: 'modules/' + f,
      sections: st.sections, tools: st.tools, quizTopics: qz.topics, search: st.search,
    });
    log(`  ${id.padEnd(34)} ${String(st.sections.length).padStart(3)} sections ${String(st.tools.length).padStart(3)} tools ` +
        `${String(qz.topics.length).padStart(3)} quiz topics (${qz.total} generators) ${String(st.search.length).padStart(4)} chunks  ${Date.now() - t1} ms` +
        (qz.error ? '  [quiz error: ' + qz.error + ']' : ''));
  }

  // Bridge must sit next to modules/ (the tag is ../bridge.js). When writing elsewhere, copy it.
  const bridgeSrc = path.join(APP_ROOT, 'public', 'bridge.js');
  const bridgeDst = path.join(outDir, 'bridge.js');
  if (path.resolve(bridgeSrc) !== path.resolve(bridgeDst) && fs.existsSync(bridgeSrc)) fs.copyFileSync(bridgeSrc, bridgeDst);

  const catalog = { generatedAt: new Date().toISOString(), source, modules };
  fs.writeFileSync(path.join(outDir, 'catalog.json'), JSON.stringify(catalog));
  log(`synced ${modules.length} ${source} modules from ${sk} → ${outDir} in ${Date.now() - t0} ms`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error('sync failed: ' + (e && e.stack || e)); process.exit(1); }
}
