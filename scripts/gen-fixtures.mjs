#!/usr/bin/env node
/*
 * Generate parity fixtures for the Rust core crate (crates/studykit-core) from the
 * ORIGINAL JavaScript engines of the studykit project:
 *
 *   src/modules/cryptography/js/t6-numbertheory.js            -> tests/fixtures/numtheory.json
 *   src/modules/compilers-and-formal-languages/js/re-core.js
 *   src/modules/compilers-and-formal-languages/js/re-deriv.js -> tests/fixtures/regex.json
 *
 * The studykit repo is looked up in $STUDYKIT_DIR, then ../studykit (sibling of this repo),
 * then ~/Projects/studykit, then the sandbox mount.
 *
 * The engine files are plain function declarations (indented by two spaces, written to be
 * concatenated into a page), so they are evaluated with `new Function` and the declared
 * function names are collected with /^  function (\w+)/gm.
 *
 * tests/fixtures/srs.json is NOT written here: it is produced from src/core/srs.ts.
 *
 * Usage: node scripts/gen-fixtures.mjs   (or: npm run fixtures)
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const outDir = path.join(appRoot, 'tests', 'fixtures');

function findStudykit() {
  const candidates = [
    process.env.STUDYKIT_DIR,
    path.resolve(appRoot, '..', 'studykit'),
    path.join(os.homedir(), 'Projects', 'studykit'),
    '/sessions/zen-stoic-pasteur/mnt/studykit',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'src', 'modules', 'cryptography', 'js', 't6-numbertheory.js'))) return dir;
  }
  throw new Error('studykit repo not found; set STUDYKIT_DIR. Tried:\n  ' + candidates.join('\n  '));
}

/** Evaluate concatenated engine files and return an object of their top-level functions. */
function loadEngine(files) {
  const src = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const names = new Set();
  const re = /^  function (\w+)/gm;
  let m;
  while ((m = re.exec(src))) names.add(m[1]);
  if (!names.size) throw new Error('no functions found in ' + files.join(', '));
  // eslint-disable-next-line no-new-func
  return new Function(src + '\nreturn {' + [...names].join(',') + '};')();
}

const root = findStudykit();
const modDir = path.join(root, 'src', 'modules');
const NT = loadEngine([path.join(modDir, 'cryptography', 'js', 't6-numbertheory.js')]);
const RE = loadEngine([
  path.join(modDir, 'compilers-and-formal-languages', 'js', 're-core.js'),
  path.join(modDir, 'compilers-and-formal-languages', 'js', 're-deriv.js'),
]);

for (const fn of ['ntGcd', 'ntModPow', 'ntInverse', 'ntPhiCount', 'ntPhiFactor', 'ntOrder', 'ntOrderSearch', 'ntCrtEuclid', 'ntCrtEnumerate', 'ntIsPrime']) {
  if (typeof NT[fn] !== 'function') throw new Error('number theory engine lacks ' + fn);
}
for (const fn of ['reParse', 'rePrint', 'reNullable', 'reDer', 'reSimp', 'reMatcher', 'reAllStrings']) {
  if (typeof RE[fn] !== 'function') throw new Error('regex engine lacks ' + fn);
}

/* ------------------------------------------------------------------ number theory */

function check(cond, msg) { if (!cond) throw new Error('engine self-check failed: ' + msg); }

const nt = {
  source: 'src/modules/cryptography/js/t6-numbertheory.js',
  notes: [
    'gcd: [a, b, gcd]',
    'modPow: [a, e, n, a^e mod n]  (n = 1 gives 0)',
    'inverse: [a, n, inverse | null]',
    'phi: [n, phi(n)]',
    'order: [a, n, order | null]  (null when gcd(a, n) != 1; n >= 2)',
    'crt: [a, p, b, q, x | null]  x = a mod p, b mod q, 0 <= x < p*q; null when gcd(p, q) != 1',
    'isPrime: [n, bool]',
  ],
  gcd: [], modPow: [], inverse: [], phi: [], order: [], crt: [], isPrime: [],
};

for (let a = 0; a <= 36; a++) for (let b = 0; b <= 36; b++) nt.gcd.push([a, b, NT.ntGcd(a, b)]);
for (const [a, b] of [[60, 14], [150, 18], [1071, 462], [123456, 7890], [999999, 333333], [1 << 20, 3 << 12], [832040, 514229]]) {
  nt.gcd.push([a, b, NT.ntGcd(a, b)]);
}

for (let n = 1; n <= 23; n++) for (let a = 0; a <= 12; a++) for (let e = 0; e <= 18; e += (e < 6 ? 1 : 3)) {
  nt.modPow.push([a, e, n, NT.ntModPow(a, e, n)]);
}
// the worked examples, and a few bigger moduli that still stay well inside 2^53 in JS
for (const [a, e, n] of [[139, 2915, 17], [271, 411, 55], [3, 115, 85], [213, 4, 5], [25, 1852, 13], [46, 51, 55],
  [2, 1000000, 1000003], [7, 123456789, 999983], [65537, 65537, 3233], [12345, 6789, 1000000], [3, 0, 7]]) {
  nt.modPow.push([a, e, n, NT.ntModPow(a, e, n)]);
}

for (let n = 1; n <= 40; n++) for (let a = 0; a < n + 3; a++) nt.inverse.push([a, n, NT.ntInverse(a, n)]);

for (let n = 1; n <= 400; n++) {
  const p = NT.ntPhiCount(n);
  check(p === NT.ntPhiFactor(n), 'phi(' + n + ')');
  nt.phi.push([n, p]);
}

for (let n = 2; n <= 90; n++) for (let a = 0; a < n; a++) {
  const o = NT.ntOrder(a, n);
  check(o === NT.ntOrderSearch(a, n), 'order(' + a + ',' + n + ')');
  nt.order.push([a, n, o]);
}

for (let p = 1; p <= 14; p++) for (let q = 1; q <= 14; q++) for (let a = 0; a < p; a += Math.max(1, p >> 2)) for (let b = 0; b < q; b += Math.max(1, q >> 2)) {
  const r = NT.ntCrtEuclid(a, p, b, q);
  const x = r.solution === null || r.solution === undefined ? null : r.solution;
  if (x !== null) {
    const e = NT.ntCrtEnumerate(a, p, b, q);
    check(e.solution === x, 'crt(' + [a, p, b, q] + ')');
  }
  nt.crt.push([a, p, b, q, x]);
}

for (let n = 0; n <= 3000; n++) nt.isPrime.push([n, NT.ntIsPrime(n)]);
for (const n of [1000003, 999983, 999999, 1000001, 7919 * 7907, 104729, 2147483647, 2147483649]) {
  nt.isPrime.push([n, NT.ntIsPrime(n)]);
}

/* ------------------------------------------------------------------ regex */

/*
 * Shared notation (both the JS reParse and the Rust parser):
 *   0 = ZERO, 1 = ONE, other letters / digits 2-9 = characters,
 *   + = alternation, · or . or juxtaposition = sequence, * = postfix star, ( ) group.
 * Whitespace is ignored. No ~, {n}, or (x:r) records — the Rust AST is the basic one.
 */
const REGEXES = [
  '0', '1', 'a', 'b', 'a + b', 'ab', 'a·b', 'a.b', 'a*', '(a + b)*', 'a*b*', '(ab)*', '(a + b)*·b',
  'a·(b·a)*', '(a·b)*·a', '1 + a·(b·a)*·b', '(1 + a)*', 'a*·(b·a*)*', '(a + ba)·(a + ba)*', 'a·(aaa)*',
  '(aa + bb + (ab + ba)·(aa + bb)*·(ba + ab))*·(b + (ab + ba)·(bb + aa)*·a)', '((ba)*·a*)*·a + ba',
  '(a*)*·b', '0*', '1*', 'a·0', '0 + a', 'a + 1', '(a + b)*·a·b·(a + b)*', '(b + ab)*·(1 + a)',
  '(aa)*', '(aa)*·a', 'a·a*·b·b*', '(a + b)·(a + b)·(a + b)', '((a + b)·(a + b))*', 'b*·(a·b*·a·b*)*',
  '(a + 1)·(a + 1)·aa', '(a·b + b·a)*', 'a + a', '(0 + a)·(1·b)', '(a*·b*)*', 'ab + a·(b + 1)·b*',
];

const MAXLEN = 6;
const strings = RE.reAllStrings(['a', 'b'], MAXLEN);
const rx = {
  source: 'src/modules/compilers-and-formal-languages/js/re-core.js + re-deriv.js',
  notes: [
    'strings: every string over {a,b} of length <= maxLen, in the order used by matches',
    'cases[i].matches: one char per string, "1" if reMatcher(reParse(re), s, true) else "0"',
    'cases[i].matchesNoSimp: same with simp = false (only for strings up to length 4)',
    'cases[i].printed: rePrint(reParse(re)); cases[i].der: { c: rePrint(reSimp(reDer(c, r))) }',
  ],
  alphabet: ['a', 'b'],
  maxLen: MAXLEN,
  strings,
  cases: [],
};

for (const src of REGEXES) {
  const r = RE.reParse(src);
  let matches = '', noSimp = '';
  for (const s of strings) {
    const m = RE.reMatcher(r, s, true);
    matches += m ? '1' : '0';
    if (s.length <= 4) {
      const m2 = RE.reMatcher(r, s, false);
      check(m2 === m, 'simp changes the answer for ' + src + ' on "' + s + '"');
      noSimp += m2 ? '1' : '0';
    }
  }
  const der = {};
  for (const c of ['a', 'b']) der[c] = RE.rePrint(RE.reSimp(RE.reDer(c, r)));
  rx.cases.push({ re: src, printed: RE.rePrint(r), nullable: RE.reNullable(r), der, matches, matchesNoSimp: noSimp });
}

const bad = [];
for (const src of ['', '(', 'a +', '(a', 'a)', '*', '+a', 'a**)']) {
  let ok = true;
  try { RE.reParse(src); } catch (e) { ok = false; }
  bad.push({ re: src, parses: ok });
}
rx.parseErrors = bad;

/* ------------------------------------------------------------------ write */

fs.mkdirSync(outDir, { recursive: true });
function write(name, obj) {
  const file = path.join(outDir, name);
  fs.writeFileSync(file, JSON.stringify(obj) + '\n');
  return fs.statSync(file).size;
}
const ntSize = write('numtheory.json', nt);
const rxSize = write('regex.json', rx);

const ntCounts = Object.entries(nt).filter(([, v]) => Array.isArray(v) && k(v)).map(([k2, v]) => k2 + '=' + v.length);
function k(v) { return v.length && Array.isArray(v[0]); }
const ntTotal = ['gcd', 'modPow', 'inverse', 'phi', 'order', 'crt', 'isPrime'].reduce((t, key) => t + nt[key].length, 0);
const rxTotal = rx.cases.length * strings.length;
console.log('studykit engines from ' + root);
console.log('numtheory.json  ' + ntTotal + ' cases (' + ntCounts.join(', ') + '), ' + ntSize + ' bytes');
console.log('regex.json      ' + rx.cases.length + ' regexes x ' + strings.length + ' strings = ' + rxTotal +
  ' match cases (+ der/print/nullable per regex, ' + bad.length + ' parse-error cases), ' + rxSize + ' bytes');
