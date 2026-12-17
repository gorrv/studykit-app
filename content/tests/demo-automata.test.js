'use strict';
/**
 * Regular Languages, Machine by Machine.
 *
 * The oracle is the host's own regex engine: every expression is
 * translated to a JavaScript RegExp here, independently of the page's
 * parser, and the four matchers on the page (Thompson simulation, subset
 * DFA, minimal DFA, Brzozowski derivatives) must all agree with it on
 * every word up to length 7. Minimal-DFA sizes are checked against a
 * table-filling algorithm written here, which is a different method from
 * the page's partition refinement.
 */
const { loadModule, Suite, checkStructure, checkQuestionBank } = require('./lib/harness');

/* Translate the module's syntax to a JS RegExp. Deliberately a separate,
   character-level translation — it shares no code with REGEX.parse. */
function toJS(src) {
  const s = src.replace(/\s+/g, '').replace(/ε/g, '(?:)').replace(/∅/g, '(?!)');
  return new RegExp('^(?:' + s + ')$');
}

function* words(alpha, maxLen) {
  yield '';
  let layer = [''];
  for (let n = 1; n <= maxLen; n++) {
    const next = [];
    for (const w of layer) for (const c of alpha) { next.push(w + c); }
    for (const w of next) yield w;
    layer = next;
  }
}

/* Table-filling minimisation: mark pairs distinguishable until stable,
   count classes of the unmarked relation. */
function minSize(d) {
  const n = d.n, mark = Array.from({ length: n }, () => new Array(n).fill(false));
  for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) if (d.accept[p] !== d.accept[q]) mark[p][q] = true;
  let changed = true;
  while (changed) {
    changed = false;
    for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) {
      if (mark[p][q]) continue;
      if (d.alpha.some(c => mark[d.delta[p][c]][d.delta[q][c]])) { mark[p][q] = true; changed = true; }
    }
  }
  const cls = []; let k = 0;
  for (let p = 0; p < n; p++) {
    if (cls[p] !== undefined) continue;
    for (let q = p; q < n; q++) if (!mark[p][q]) cls[q] = k;
    k++;
  }
  return k;
}

function randRegex(r, depth) {
  const sym = () => 'ab'[Math.floor(r() * 2)];
  if (depth <= 0 || r() < 0.22) { const x = r(); return x < 0.06 ? 'ε' : x < 0.09 ? '∅' : sym(); }
  const k = r();
  const a = randRegex(r, depth - 1);
  if (k < 0.35) return '(' + a + ')(' + randRegex(r, depth - 1) + ')';
  if (k < 0.65) return '(' + a + '|' + randRegex(r, depth - 1) + ')';
  if (k < 0.82) return '(' + a + ')*';
  if (k < 0.92) return '(' + a + ')+';
  return '(' + a + ')?';
}

module.exports = async function run() {
  const s = new Suite('demo-automata');
  const m = await loadModule('demo-automata.html');
  const W = m.window;

  await checkStructure(s, m);
  checkQuestionBank(s, m, 1500);

  const { REGEX, NFA, DFA, DERIV } = W;
  s.ok('engines are exposed', !!(REGEX && NFA && DFA && DERIV));

  /* ---------- parser ---------- */
  [['ab|c', 'ab|c'], ['(a|b)*abb', '(a|b)*abb'], ['a(b|c)', 'a(b|c)'], ['(ab)*', '(ab)*'], ['a**', '(a*)*'],
   ['(a|)', 'a|ε'], ['a b', 'ab'], ['((a))', 'a'], ['(a*)*', '(a*)*']].forEach(([src, want]) =>
    s.is(`show(parse(${src}))`, REGEX.show(REGEX.parse(src)), want));
  ['(a', 'a)', '*a', 'a|*', 'A', 'a.b', '(|*)'].forEach(src => {
    let threw = false;
    try { REGEX.parse(src); } catch (e) { threw = true; }
    s.ok(`parse rejects "${src}"`, threw);
  });

  /* ---------- the four matchers against the oracle ---------- */
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const fixed = ['(a|b)*abb', 'a*b*', '(ab|ba)*', 'b*(ab*ab*)*', '(a|b)*aa(a|b)*', '(ab|a)*b', 'ε', '∅', 'a?b+', '(a*b*)*', '(a|ε)(b|ε)'];
  const exprs = fixed.concat(Array.from({ length: 140 }, () => randRegex(r, 4)));
  const bad = [];
  let checked = 0;
  exprs.forEach(src => {
    const ast = REGEX.parse(src), re = toJS(src);
    // printing and re-parsing must not change the language
    const re2 = toJS(REGEX.show(ast));
    const nfa = NFA.thompson(ast);
    if (nfa.n !== NFA.predictSize(ast)) bad.push(`${src}: Thompson made ${nfa.n} states, formula says ${NFA.predictSize(ast)}`);
    if (nfa.edges.some(e => nfa.edges.filter(f => f.from === e.from).length > 2)) bad.push(`${src}: a state has more than two arrows`);
    const d = DFA.subset(nfa, ['a', 'b']), min = DFA.minimize(d);
    if (min.n !== minSize(d)) bad.push(`${src}: minimised to ${min.n}, table-filling says ${minSize(d)}`);
    if (minSize(min) !== min.n) bad.push(`${src}: the minimal DFA is not minimal`);
    for (const w of words('ab', 7)) {
      const want = re.test(w);
      checked++;
      if (re2.test(w) !== want) { bad.push(`${src}: printing changed the language at "${w}"`); break; }
      if (NFA.simulate(nfa, w).accepted !== want) { bad.push(`${src}: NFA wrong on "${w}"`); break; }
      if (DFA.run(d, w).accepted !== want) { bad.push(`${src}: DFA wrong on "${w}"`); break; }
      if (DFA.run(min, w).accepted !== want) { bad.push(`${src}: min DFA wrong on "${w}"`); break; }
      if (DERIV.match(ast, w).accepted !== want) { bad.push(`${src}: derivatives wrong on "${w}"`); break; }
    }
  });
  s.is(`${exprs.length} expressions × 255 words: NFA, DFA, minimal DFA and derivatives all agree with RegExp`, bad.length, 0, bad.slice(0, 3).join(' | '));
  s.ok('the agreement check really ran', checked >= exprs.length * 255, `${checked} checks`);

  /* ---------- enumeration and equivalence ---------- */
  const ebad = [];
  exprs.slice(0, 60).forEach(src => {
    const re = toJS(src), min = DFA.minimize(DFA.fromRegex(src, ['a', 'b']));
    const want = [...words('ab', 6)].filter(w => re.test(w)).slice(0, 8);
    const got = Array.from(DFA.enumerate(min, 8, 6));
    if (JSON.stringify(got) !== JSON.stringify(want)) ebad.push(`${src}: enumerate ${got} ≠ ${want}`);
  });
  s.is('shortlex enumeration matches a brute-force filter', ebad.length, 0, ebad.slice(0, 2).join(' | '));

  const qbad = [];
  for (let i = 0; i < 80; i++) {
    const x = exprs[i], y = exprs[(i * 7 + 3) % exprs.length];
    const dx = DFA.minimize(DFA.fromRegex(x, ['a', 'b'])), dy = DFA.minimize(DFA.fromRegex(y, ['a', 'b']));
    const diff = DFA.distinguish(dx, dy), rx = toJS(x), ry = toJS(y);
    const first = [...words('ab', 8)].find(w => rx.test(w) !== ry.test(w));
    if (diff === null && first !== undefined) qbad.push(`${x} vs ${y}: said equal, differ on "${first}"`);
    if (diff !== null && (first === undefined || diff.word.length !== first.length || rx.test(diff.word) === ry.test(diff.word)))
      qbad.push(`${x} vs ${y}: counterexample "${diff.word}" wrong (brute force: "${first}")`);
  }
  s.is('equivalence: verdicts and shortest counterexamples match brute force', qbad.length, 0, qbad.slice(0, 2).join(' | '));
  s.ok('(a*b*)* ≡ (a|b)*', DFA.distinguish(DFA.minimize(DFA.fromRegex('(a*b*)*', ['a', 'b'])), DFA.minimize(DFA.fromRegex('(a|b)*', ['a', 'b']))) === null);

  /* known minimal sizes */
  [['(a|b)*abb', 4], ['b*(ab*ab*)*', 2], ['(0|1)*1(0|1)', 4], ['(0|1)*1(0|1)(0|1)', 8], ['(0|1)*1(0|1)(0|1)(0|1)', 16], ['∅', 1], ['a', 3]]
    .forEach(([src, n]) => {
      const ast = REGEX.parse(src), al = REGEX.alphabet(ast).length ? REGEX.alphabet(ast) : ['a'];
      s.is(`minimal DFA for ${src} has ${n} states`, DFA.minimize(DFA.subset(NFA.thompson(ast), al)).n, n);
    });

  /* derivatives: a couple by hand */
  const sh = (src, c) => REGEX.show(DERIV.d(DERIV.simplify(REGEX.parse(src)), c));
  s.is('∂a(ab) = b', sh('ab', 'a'), 'b');
  s.is('∂b(ab) = ∅', sh('ab', 'b'), '∅');
  s.is('∂a(a*b) = a*b', sh('a*b', 'a'), 'a*b');
  s.is('∂b(a*b) = ε', sh('a*b', 'b'), 'ε');

  /* ---------- the tools, driven through the page ---------- */
  const set = (id, v) => { m.doc.getElementById(id).value = v; };
  set('th-re', '(a|b)*abb'); set('th-word', 'babb'); W.thompsonTool();
  s.has('Thompson tool: 14 states for (a|b)*abb', m.text('th-output'), '14states');
  s.has('Thompson tool accepts babb', m.text('th-output'), 'accept');
  s.ok('Thompson tool draws a diagram', m.html('th-output').indexOf('<svg') >= 0);
  set('th-re', '(a|b'); W.thompsonTool();
  s.has('Thompson tool reports a parse error', m.html('th-output'), 'tool-error');

  set('ss-re', '(a|b)*abb'); W.subsetTool();
  s.has('subset tool: 5 DFA states for (a|b)*abb', m.text('ss-output'), '5DFA states');
  W.subsetToolStep('last');
  s.ok('subset tool: the last step leaves no future rows', m.$$('#ss-output tr.ix-future').length === 0);

  set('dr-re', '(a|b)*abb'); set('dr-word', 'aabb'); W.dfaRunTool();
  s.has('DFA tool: 4-state minimal DFA', m.text('dr-output'), '4minimal DFA');
  s.has('DFA tool lists abb first', m.text('dr-output'), 'abb');

  set('eq-a', '(a*b*)*'); set('eq-b', '(a|b)*'); W.equivTool();
  s.has('equivalence tool: equal', m.text('eq-output'), 'Equivalent');
  set('eq-a', '(a|b)*'); set('eq-b', 'a*|b*'); W.equivTool();
  s.has('equivalence tool: counterexample ab', m.text('eq-output'), 'disagree on is ab');

  set('dv-re', '(ab|a)*b'); set('dv-word', 'aabab'); W.derivTool();
  s.has('derivative tool: aabab matches', m.text('dv-output'), 'matches');

  return s;
};
