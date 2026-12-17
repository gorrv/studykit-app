'use strict';
/**
 * Algorithms in Motion.
 *
 * The engines are checked against implementations written here, separately,
 * in the most obvious way possible — a slow, plain version of each algorithm
 * that counts its own comparisons — so a mistake has to be made twice, in two
 * different styles, to slip through.
 */
const { loadModule, Suite, checkStructure, checkQuestionBank } = require('./lib/harness');

/* ---------- independent reference implementations ---------- */
function refInsertion(a) {
  a = a.slice(); let c = 0;
  for (let i = 1; i < a.length; i++) {
    for (let j = i; j > 0; j--) { c++; if (a[j - 1] > a[j]) [a[j - 1], a[j]] = [a[j], a[j - 1]]; else break; }
  }
  return { a, c };
}
function refMerge(a) {
  let c = 0;
  const go = xs => {
    if (xs.length < 2) return xs;
    const m = Math.floor(xs.length / 2), L = go(xs.slice(0, m)), R = go(xs.slice(m)), out = [];
    let i = 0, j = 0;
    while (i < L.length && j < R.length) { c++; out.push(L[i] <= R[j] ? L[i++] : R[j++]); }
    return out.concat(L.slice(i), R.slice(j));
  };
  const a2 = go(a.slice());
  return { a: a2, c };
}
function refQuick(a) {
  a = a.slice(); let c = 0;
  const go = (lo, hi) => {
    if (lo >= hi) return;
    const p = a[hi]; let i = lo;
    for (let j = lo; j < hi; j++) { c++; if (a[j] < p) { [a[i], a[j]] = [a[j], a[i]]; i++; } }
    [a[i], a[hi]] = [a[hi], a[i]];
    go(lo, i - 1); go(i + 1, hi);
  };
  go(0, a.length - 1);
  return { a, c };
}
function refInversions(a) {
  // merge-count, so it is a different algorithm from the engine's double loop
  let inv = 0;
  const go = xs => {
    if (xs.length < 2) return xs;
    const m = xs.length >> 1, L = go(xs.slice(0, m)), R = go(xs.slice(m)), out = [];
    let i = 0, j = 0;
    while (i < L.length && j < R.length) { if (R[j] < L[i]) { inv += L.length - i; out.push(R[j++]); } else out.push(L[i++]); }
    return out.concat(L.slice(i), R.slice(j));
  };
  go(a);
  return inv;
}
function rnd(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function refHeight(keys) {
  // explicit parent-pointer array, depth recorded at insertion time
  const k = [], L = [], R = [], D = [];
  let h = -1;
  keys.forEach(x => {
    if (!k.length) { k.push(x); L.push(-1); R.push(-1); D.push(0); h = 0; return; }
    let cur = 0;
    for (;;) {
      if (x === k[cur]) return;
      const side = x < k[cur] ? L : R;
      if (side[cur] < 0) { side[cur] = k.length; k.push(x); L.push(-1); R.push(-1); D.push(D[cur] + 1); h = Math.max(h, D[cur] + 1); return; }
      cur = side[cur];
    }
  });
  return h;
}

module.exports = async function run() {
  const s = new Suite('demo-algorithms');
  const m = await loadModule('demo-algorithms.html');
  const W = m.window;

  await checkStructure(s, m);
  checkQuestionBank(s, m, 1500);

  const { SORT, GROWTH, BST } = W;
  s.ok('engines are exposed', !!(SORT && GROWTH && BST));

  /* ---------- sorting ---------- */
  const r = rnd(42);
  let bad = [];
  for (let t = 0; t < 250; t++) {
    const n = Math.floor(r() * 41), a = [];
    const range = r() < 0.3 ? 4 : 100;
    for (let i = 0; i < n; i++) a.push(Math.floor(r() * range) - (r() < 0.2 ? 50 : 0));
    const want = a.slice().sort((x, y) => x - y);
    SORT.names.forEach(name => {
      const got = SORT.run(name, a, true);
      if (JSON.stringify(Array.from(got.result)) !== JSON.stringify(want)) bad.push(`${name} mis-sorts ${a}`);
      const last = got.frames[got.frames.length - 1];
      if (JSON.stringify(Array.from(last.a)) !== JSON.stringify(want)) bad.push(`${name}: last frame is not sorted`);
      if (last.c !== got.comparisons) bad.push(`${name}: last frame count ${last.c} ≠ ${got.comparisons}`);
      for (let f = 1; f < got.frames.length; f++) if (got.frames[f].c < got.frames[f - 1].c) { bad.push(`${name}: count went backwards`); break; }
      if (SORT.run(name, a, false).comparisons !== got.comparisons) bad.push(`${name}: recording changes the count`);
    });
    const ins = SORT.run('insertion', a, false);
    if (ins.comparisons !== refInsertion(a).c) bad.push(`insertion count ${ins.comparisons} ≠ ${refInsertion(a).c} on ${a}`);
    if (ins.writes / 2 !== refInversions(a)) bad.push(`insertion swaps ≠ inversions on ${a}`);
    if (SORT.inversions(a) !== refInversions(a)) bad.push(`inversions wrong on ${a}`);
    if (SORT.run('merge', a, false).comparisons !== refMerge(a).c) bad.push(`merge count wrong on ${a}`);
    if (SORT.run('quick', a, false).comparisons !== refQuick(a).c) bad.push(`quick count wrong on ${a}`);
    if (SORT.run('selection', a, false).comparisons !== n * (n - 1) / 2 && n > 0) bad.push(`selection count wrong on ${a}`);
  }
  s.is('250 random arrays: every sort sorts, and every count matches an independent implementation', bad.length, 0, bad.slice(0, 3).join(' | '));

  // Closed forms the notes quote.
  [8, 64, 200].forEach(n => {
    const sorted = SORT.make('sorted', n), rev = SORT.make('reversed', n);
    s.is(`insertion on sorted n=${n} makes n−1 comparisons`, SORT.run('insertion', sorted, false).comparisons, n - 1);
    s.is(`insertion on reversed n=${n} makes n(n−1)/2`, SORT.run('insertion', rev, false).comparisons, n * (n - 1) / 2);
    s.is(`quicksort on sorted n=${n} makes n(n−1)/2`, SORT.run('quick', sorted, false).comparisons, n * (n - 1) / 2);
    s.ok(`merge sort n=${n} stays under n·⌈log₂ n⌉`, SORT.run('merge', SORT.make('random', n, 5), false).comparisons <= n * Math.ceil(Math.log2(n)));
  });
  ['random', 'sorted', 'reversed', 'nearly', 'few'].forEach(k => {
    const a = SORT.make(k, 50, 9);
    s.is(`make(${k}) gives 50 items`, a.length, 50);
  });
  s.same('make(random) is a permutation of 1..n', SORT.make('random', 30, 4).slice().sort((x, y) => x - y), Array.from({ length: 30 }, (_, i) => i + 1));

  /* ---------- growth ---------- */
  bad = [];
  for (let n = 0; n <= 70; n++) {
    const a = Array.from({ length: n }, (_, i) => 3 * i + 2);
    for (let x = 0; x <= 3 * n + 4; x++) {
      const g = GROWTH.bsearch(a, x), want = a.indexOf(x);
      if (g.index !== want || g.found !== (want >= 0)) bad.push(`bsearch(${n}, ${x}) = ${g.index}, want ${want}`);
      const used = g.probes.filter(p => p.rel !== 'empty').length;
      if (used > GROWTH.worstProbes(n)) bad.push(`bsearch(${n}, ${x}) used ${used} > worst ${GROWTH.worstProbes(n)}`);
    }
    let k = 0, len = n; while (len > 0) { k++; len = Math.floor(len / 2); }
    if (GROWTH.worstProbes(n) !== k) bad.push(`worstProbes(${n}) = ${GROWTH.worstProbes(n)}, halving count ${k}`);
  }
  s.is('binary search agrees with indexOf and never exceeds its worst case', bad.length, 0, bad.slice(0, 3).join(' | '));

  // Crossover: brute force over every n.
  [['n2', 1, 'nlogn', 20], ['n2', 3, 'n', 90], ['n3', 1, 'n2', 50], ['exp2', 1, 'n3', 1], ['nlogn', 1, 'n', 8]].forEach(([fa, ca, fb, cb]) => {
    const A = GROWTH.BY[fa].f, B = GROWTH.BY[fb].f;
    let want = null;
    for (let n = 20000; n >= 2; n--) { if (ca * A(n) >= cb * B(n)) want = n; else break; }
    s.is(`crossover ${ca}·${fa} vs ${cb}·${fb}`, GROWTH.crossover(fa, ca, fb, cb, 20000), want);
  });
  s.is('crossover of 2ⁿ against n³ is 10', GROWTH.crossover('exp2', 1, 'n3', 1, 20000), 10);
  s.near('factorial matches the product for n = 12', GROWTH.BY.fact.f(12), 479001600, 1e-3);
  s.near('factorial via Stirling stays accurate at n = 40', Math.log(GROWTH.BY.fact.f(40)),
    Array.from({ length: 39 }, (_, i) => Math.log(i + 2)).reduce((x, y) => x + y, 0), 1e-8);

  /* ---------- binary search trees ---------- */
  bad = [];
  for (let t = 0; t < 300; t++) {
    const n = Math.floor(r() * 30), keys = Array.from({ length: n }, () => Math.floor(r() * 60));
    const tree = BST.build(keys), uniq = [...new Set(keys)].sort((x, y) => x - y);
    if (JSON.stringify(Array.from(BST.inorder(tree))) !== JSON.stringify(uniq)) bad.push(`in-order not sorted for ${keys}`);
    if (BST.height(tree) !== refHeight(keys)) bad.push(`height ${BST.height(tree)} ≠ ${refHeight(keys)} for ${keys}`);
    if (BST.size(tree) !== uniq.length) bad.push('size wrong');
    const again = BST.build(Array.from(BST.preorder(tree)));
    if (JSON.stringify(Array.from(BST.preorder(again))) !== JSON.stringify(Array.from(BST.preorder(tree)))) bad.push('pre-order does not rebuild the tree');
    for (let x = -1; x <= 61; x += 3) {
      const sr = BST.search(tree, x);
      if (sr.found !== uniq.includes(x)) bad.push(`search ${x} wrong`);
      if (sr.path.length > BST.height(tree) + 1) bad.push('search path longer than the tree');
    }
    const lay = BST.layout(tree);
    if (lay.some((p, i) => p.x !== i)) bad.push('layout x is not the in-order rank');
  }
  s.is('300 random BSTs agree with an independent array-based tree', bad.length, 0, bad.slice(0, 3).join(' | '));
  s.is('sorted insertion builds a path', BST.height(BST.build([1, 2, 3, 4, 5, 6, 7, 8])), 7);
  s.is('middle-first insertion of 15 keys is perfectly balanced', BST.height(BST.build(BST.balancedOrder(Array.from({ length: 15 }, (_, i) => i)))), 3);
  [1, 2, 3, 7, 8, 1000].forEach(n => s.is(`minHeight(${n})`, BST.minHeight(n), Math.floor(Math.log2(n))));

  /* ---------- the tools, driven through the page ---------- */
  const set = (id, v) => { m.doc.getElementById(id).value = v; };
  set('sv-alg', 'quick'); set('sv-input', '1, 2, 3, 4, 5, 6, 7, 8');
  W.sortViz();
  s.has('sorting visualiser reports quicksort\'s worst case on sorted input', m.text('sv-output'), '28 comparisons');
  W.sortVizStep('last');
  s.has('the last frame says it is sorted', m.text('sv-output'), 'Sorted, using 28 comparisons');
  set('sv-input', '3, x, 1');
  W.sortViz();
  s.has('bad input is reported, not thrown', m.html('sv-output'), 'tool-error');

  set('sc-n', '64'); set('sc-kind', 'sorted'); W.sortCount();
  s.has('comparison experiment: insertion on sorted n=64 is 63', m.text('sc-output'), '63');
  s.has('comparison experiment names the winner', m.text('sc-output'), 'Insertion sort');

  set('cx-fa', 'n2'); set('cx-ca', '1'); set('cx-fb', 'nlogn'); set('cx-cb', '20'); W.crossTool();
  s.has('crossover tool shows n₀', m.text('cx-output'), 'n₀ = ' + GROWTH.crossover('n2', 1, 'nlogn', 20, 20000));

  set('bs-n', '24'); set('bs-x', '47'); W.bsearchTool();
  W.bsearchToolStep('last');
  s.has('binary search finds 47 at index 15', m.text('bs-output'), 'index 15');

  set('bt-keys', '1, 2, 3, 4, 5'); set('bt-find', '9'); W.bstBuild();
  s.has('tree builder reports height 4 for sorted input', m.text('bt-output'), '4height');
  s.has('tree builder reports the failed search', m.text('bt-output'), 'absent');

  set('bh-n', '31'); set('bh-t', '100'); W.bstShape();
  s.has('random-tree experiment reports the balanced height', m.text('bh-output'), '4perfectly balanced');

  return s;
};
