'use strict';
/**
 * The build itself.
 *
 * A source tree fails quietly in two directions: an include that points
 * nowhere (loud, the build throws) and a file nothing includes (silent — it
 * looks like live code, gets maintained, and ships to no one). These check
 * both, plus that the built output really is self-contained.
 */

const fs = require('fs');
const path = require('path');
const { Suite, ROOT, DIST } = require('./lib/harness');
const { buildModule } = require('../build');

const SRC = path.join(ROOT, 'src');

/** Every file under a directory, as paths relative to src/. */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(path.relative(SRC, full));
  }
  return out;
}

module.exports = async function run() {
  const s = new Suite('build');

  const ids = fs.readdirSync(path.join(SRC, 'modules'))
    .filter(d => fs.statSync(path.join(SRC, 'modules', d)).isDirectory());
  s.ok('there are modules to build', ids.length > 0);

  const includedByAll = new Set();
  for (const id of ids) {
    let built = null;
    try {
      built = buildModule(id);
    } catch (e) {
      s.ok(`${id}: builds`, false, e.message);
      continue;
    }
    s.ok(`${id}: builds`, true);
    built.used.forEach(u => includedByAll.add(u));

    // Self-contained: nothing may be fetched at runtime except web fonts,
    // which degrade to a system stack offline.
    const external = (built.html.match(/<script[^>]+\bsrc=|<link[^>]+\brel="stylesheet"[^>]*>/g) || [])
      .filter(tag => !/fonts\.googleapis\.com/.test(tag));
    s.ok(`${id}: no external scripts or stylesheets`, external.length === 0, external.join(' | '));

    s.ok(`${id}: no unresolved include`, built.html.indexOf('@include') < 0);
    s.ok(`${id}: has a title`, /<title>[^<]+<\/title>/.test(built.html));
    s.ok(`${id}: closes its html`, built.html.trim().endsWith('</html>'));

    // Both palettes must define every token the stylesheet reads. A token
    // defined only in the light palette is invisible in dark mode, which is
    // the one CSS bug the DOM tests can never see.
    const css = (built.html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
    // Scanned over the whole file, not just the stylesheet: the tools draw
    // SVG from JavaScript, and `stroke="var(--muted)"` in a string literal
    // is exactly as invisible as a missing stylesheet token — more so, in
    // fact, because an undefined stroke renders as black on both palettes
    // and looks deliberate. One was shipped that way before this line read
    // the whole document.
    // Only complete `var(--name)` references count: a few tools build a
    // token name by concatenation (`'var(--clu' + i + ')'`), and the
    // fragment before the join is not a token anyone defined.
    const used = new Set((built.html.match(/var\(\s*(--[\w-]+)\s*[,)]/g) || [])
      .map(v => v.replace(/var\(\s*/, '').replace(/\s*[,)]$/, '')));

    const palette = re => {
      const block = css.match(re);
      return new Set(block ? (block[1].match(/(--[\w-]+)\s*:/g) || [])
        .map(d => d.replace(/\s*:$/, '')) : []);
    };
    const light = palette(/:root[^{]*\{([\s\S]*?)\}/);
    const dark = palette(/html\[data-theme="dark"\][^{]*\{([\s\S]*?)\}/);

    // Some modules declare extra tokens in a second :root block; collect those too.
    let m2, extra = /:root[^{]*\{([\s\S]*?)\}/g;
    while ((m2 = extra.exec(css))) {
      (m2[1].match(/(--[\w-]+)\s*:/g) || []).forEach(d => light.add(d.replace(/\s*:$/, '')));
    }
    let m3, extraDark = /html\[data-theme="dark"\][^{]*\{([\s\S]*?)\}/g;
    while ((m3 = extraDark.exec(css))) {
      (m3[1].match(/(--[\w-]+)\s*:/g) || []).forEach(d => dark.add(d.replace(/\s*:$/, '')));
    }

    const undef = [...used].filter(t => !light.has(t));
    s.ok(`${id}: every CSS token is defined`, undef.length === 0, undef.join(', '));

    const lightOnly = [...used].filter(t => light.has(t) && !dark.has(t));
    s.ok(`${id}: every token used has a dark value`, lightOnly.length === 0, lightOnly.join(', '));

    // Every topic's scripts are concatenated into one page, so two topics
    // declaring the same top-level function is not an error — the later one
    // silently replaces the earlier, and the earlier topic's tool starts
    // running the later topic's code. That happened once (two runForge),
    // and was only noticed because the replaced tool happened to render
    // something different. Checked directly instead.
    const scripts = (built.html.match(/<script>([\s\S]*?)<\/script>/g) || []).join('\n');
    const declared = (scripts.match(/^ {0,2}function ([A-Za-z0-9_$]+)\s*\(/gm) || [])
      .map(d => d.replace(/^ {0,2}function /, '').replace(/\s*\($/, ''));
    const seenFn = new Set(), dupFn = new Set();
    declared.forEach(n => { if (seenFn.has(n)) dupFn.add(n); seenFn.add(n); });
    s.ok(`${id}: no two scripts declare the same top-level function`, dupFn.size === 0,
      [...dupFn].join(', '));
  }

  // Orphan check: every source file should reach a module, except the
  // templates themselves and the static site files copied verbatim.
  const all = walk(SRC).filter(f =>
    !f.endsWith(path.join('index.html')) || !f.startsWith('modules'));
  const orphans = all.filter(f =>
    !includedByAll.has(f) &&
    true);
  s.ok('no orphaned source files', orphans.length === 0, orphans.slice(0, 5).join(', '));

  // And the built tree is exactly one file per module, nothing else.
  const built = fs.existsSync(path.join(DIST, 'modules')) ? fs.readdirSync(path.join(DIST, 'modules')).sort() : [];
  s.same('dist/modules holds one file per module', built, ids.map(i => i + '.html').sort());

  return s;
};
