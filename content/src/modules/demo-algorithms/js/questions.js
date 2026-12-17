  /* ============================================================
     QUESTION BANK — every answer is computed by the same engines the
     tools use, so a question can never disagree with the visualiser.
     ============================================================ */
  function algoInts(s) { return (String(s).match(/-?\d+/g) || []).map(Number); }
  function algoListCheck(ans) {
    return function (v) {
      var got = algoInts(v);
      return { ok: got.length === ans.length && got.every(function (x, i) { return x === ans[i]; }),
               msg: got.length !== ans.length ? 'Expected ' + ans.length + ' numbers, got ' + got.length + '.' : '' };
    };
  }
  function algoNumCheck(ans) { return function (v) { var g = algoInts(v); return { ok: g.length === 1 && g[0] === ans }; }; }
  function algoDistinct(k, lo, hi) {
    var pool = []; for (var i = lo; i <= hi; i++) pool.push(i);
    for (var j = pool.length - 1; j > 0; j--) { var r = Math.floor(Math.random() * (j + 1)); var t = pool[j]; pool[j] = pool[r]; pool[r] = t; }
    return pool.slice(0, k);
  }
  function algoChoice(c) { return function (v) { return { ok: qzNorm(v) === qzNorm(c) }; }; }

  /* insertion sort after k outer passes */
  QZ_GEN.push({ topic: 'sorting', make: function () {
    var a = algoDistinct(6, 1, 30), k = qzInt(2, 4), b = a.slice();
    for (var i = 1; i <= k; i++) { var j = i; while (j > 0 && b[j - 1] > b[j]) { var t = b[j]; b[j] = b[j - 1]; b[j - 1] = t; j--; } }
    return { topic: 'Insertion sort', prompt: 'Insertion sort runs on <code>' + a.join(', ') + '</code>. What does the array look like after the first <strong>' + k +
      '</strong> passes of the outer loop (that is, once the first ' + (k + 1) + ' items are sorted among themselves)?',
      answer: b.join(', '), check: algoListCheck(b), placeholder: 'e.g. 1, 2, 3, 4, 5, 6',
      explain: 'Each pass takes the next item and walks it left past every larger neighbour. After ' + k + ' passes the prefix <code>' +
        b.slice(0, k + 1).join(', ') + '</code> is sorted and the suffix <code>' + b.slice(k + 1).join(', ') + '</code> is untouched.' };
  } });

  /* Lomuto partition */
  QZ_GEN.push({ topic: 'sorting', make: function () {
    var a = algoDistinct(7, 1, 40), b = a.slice(), hi = b.length - 1, p = b[hi], i = 0;
    for (var j = 0; j < hi; j++) if (b[j] < p) { var t = b[i]; b[i] = b[j]; b[j] = t; i++; }
    var u = b[i]; b[i] = b[hi]; b[hi] = u;
    return { topic: 'Quicksort partition', prompt: 'Partition <code>' + a.join(', ') + '</code> once, Lomuto style, using the <strong>last</strong> item (' + p +
      ') as the pivot: scan left to right, swap each item smaller than the pivot into a growing left block, then swap the pivot in after that block. What is the array afterwards?',
      answer: b.join(', '), check: algoListCheck(b), placeholder: 'seven numbers',
      explain: 'The items below ' + p + ' are swapped forward in the order they are met, the pivot lands at index ' + i + ', and everything after it is larger. Result: <code>' + b.join(', ') + '</code>.' };
  } });

  /* insertion sort comparisons */
  QZ_GEN.push({ topic: 'sorting', make: function () {
    var a = algoDistinct(6, 1, 20), r = SORT.run('insertion', a, false);
    var inv = SORT.inversions(a);
    return { topic: 'Counting comparisons', prompt: 'How many comparisons does insertion sort (the swap-left-while-smaller version) make on <code>' + a.join(', ') + '</code>?',
      answer: String(r.comparisons), check: algoNumCheck(r.comparisons), placeholder: 'a whole number',
      explain: 'Every swap is preceded by one comparison, and every pass that stops early makes one extra comparison that finds the item in order. This input has ' + inv +
        ' inversions (so ' + inv + ' swaps), and ' + (r.comparisons - inv) + ' passes stopped early: ' + r.comparisons + ' comparisons in all.' };
  } });

  /* merging two runs */
  QZ_GEN.push({ topic: 'sorting', make: function () {
    var v = algoDistinct(8, 1, 50), L = v.slice(0, 4).sort(function (x, y) { return x - y; }), R = v.slice(4).sort(function (x, y) { return x - y; });
    var i = 0, j = 0, c = 0;
    while (i < L.length && j < R.length) { c++; if (L[i] <= R[j]) i++; else j++; }
    return { topic: 'Merging', prompt: 'Merge the sorted runs <code>' + L.join(', ') + '</code> and <code>' + R.join(', ') + '</code>. How many comparisons does the standard merge make?',
      answer: String(c), check: algoNumCheck(c), placeholder: 'between 4 and 7',
      explain: 'Each comparison outputs one item. Comparing stops the moment one run is empty — the rest of the other run is copied for free — so the count is 8 minus the number of items left over: ' + c + '.' };
  } });

  /* which grows fastest */
  var ALGO_EXPR = [
    ['log₂(n¹⁰⁰)', 1], ['5 log n + 7', 1], ['√n', 2], ['n^0.9', 3], ['100n + 3', 4], ['n/1000', 4],
    ['n log n', 5], ['log(n!)', 5], ['n^1.5', 6], ['n²/1000', 7], ['3n² + 50n', 7], ['n² log n', 8],
    ['n³', 9], ['2ⁿ', 10], ['2ⁿ⁺⁵', 10], ['3ⁿ', 11], ['n!', 12]
  ];
  QZ_GEN.push({ topic: 'growth', make: function () {
    var pick = [], ranks = {};
    while (pick.length < 4) { var e = qzPick(ALGO_EXPR); if (!ranks[e[1]]) { ranks[e[1]] = 1; pick.push(e); } }
    var top = pick.reduce(function (m, e) { return e[1] > m[1] ? e : m; });
    return { topic: 'Rates of growth', prompt: 'Which of these grows fastest as n → ∞?', kind: 'choice',
      choices: pick.map(function (e) { return e[0]; }), answer: top[0], check: algoChoice(top[0]),
      explain: 'Drop the constants and the lower-order terms, then compare what is left. Slowest to fastest here: ' +
        pick.slice().sort(function (x, y) { return x[1] - y[1]; }).map(function (e) { return e[0]; }).join(' ≺ ') +
        '. (log(n!) is Θ(n log n), and log(n¹⁰⁰) is just 100·log n.)' };
  } });

  /* simplify to Θ */
  var ALGO_SUMS = [
    ['4n³ + 2n² log n + 1000', 'Θ(n³)', ['Θ(n² log n)', 'Θ(n⁵)', 'Θ(n³ log n)']],
    ['n log n + 20n + 7', 'Θ(n log n)', ['Θ(n)', 'Θ(n² log n)', 'Θ(log n)']],
    ['2ⁿ + n¹⁰', 'Θ(2ⁿ)', ['Θ(n¹⁰)', 'Θ(2ⁿ·n¹⁰)', 'Θ(n)']],
    ['(n + 1)²', 'Θ(n²)', ['Θ(n)', 'Θ(2n)', 'Θ(n³)']],
    ['√n + log n', 'Θ(√n)', ['Θ(log n)', 'Θ(n)', 'Θ(n log n)']],
    ['n(n − 1)/2', 'Θ(n²)', ['Θ(n)', 'Θ(n log n)', 'Θ(n²/2)']],
    ['log₂ n + log₁₀ n', 'Θ(log n)', ['Θ(log² n)', 'Θ(n)', 'Θ(1)']]
  ];
  QZ_GEN.push({ topic: 'growth', make: function () {
    var s = qzPick(ALGO_SUMS);
    return { topic: 'Simplifying', prompt: 'What is <code>' + s[0] + '</code> in Θ notation?', kind: 'choice',
      choices: [s[1]].concat(s[2]), answer: s[1], check: algoChoice(s[1]),
      explain: 'Keep the fastest-growing term and throw away its coefficient. Logs in different bases differ by a constant factor, so the base never matters inside Θ — and Θ(n²/2) is not wrong so much as not simplified: it <em>is</em> Θ(n²).' };
  } });

  /* binary search probes */
  QZ_GEN.push({ topic: 'search', make: function () {
    var n = qzInt(7, 31), a = []; for (var i = 0; i < n; i++) a.push(3 * i + 2);
    var x = Math.random() < 0.7 ? a[qzInt(0, n - 1)] : 3 * qzInt(0, n - 1) + 3;
    var r = GROWTH.bsearch(a, x), used = r.probes.filter(function (p) { return p.rel !== 'empty'; }).length;
    return { topic: 'Binary search', prompt: 'The array holds 2, 5, 8, …, ' + a[n - 1] + ' (' + n + ' items, index 0 to ' + (n - 1) + '). Binary search probes index ⌊(lo + hi)/2⌋ each time. How many array items does it look at before it ' +
      (r.found ? 'finds ' + x : 'reports that ' + x + ' is absent') + '?',
      answer: String(used), check: algoNumCheck(used), placeholder: 'a whole number',
      explain: 'The probes visit ' + r.probes.filter(function (p) { return p.rel !== 'empty'; }).map(function (p) { return a[p.mid]; }).join(' → ') + '. The worst case for ' + n + ' items is ⌊log₂ ' + n + '⌋ + 1 = ' + GROWTH.worstProbes(n) + '.' };
  } });

  QZ_GEN.push({ topic: 'search', make: function () {
    var n = qzPick([10, 50, 100, 1000, 4096, 1000000, 65535]);
    var w = GROWTH.worstProbes(n);
    return { topic: 'Binary search, worst case', prompt: 'In the worst case, how many items does binary search inspect in a sorted array of <strong>' + n.toLocaleString('en-GB') + '</strong> items?',
      answer: String(w), check: algoNumCheck(w), placeholder: 'a whole number',
      explain: 'Each probe at least halves what is left, so the worst case is ⌊log₂ n⌋ + 1. log₂ ' + n.toLocaleString('en-GB') + ' ≈ ' + Math.log2(n).toFixed(2) + ', giving ' + w + '.' };
  } });

  /* BST height */
  QZ_GEN.push({ topic: 'trees', make: function () {
    var keys = algoDistinct(qzInt(6, 8), 1, 60), t = BST.build(keys), h = BST.height(t);
    return { topic: 'BST height', prompt: 'Insert <code>' + keys.join(', ') + '</code>, in that order, into an empty binary search tree. What is its height? (A single node has height 0.)',
      answer: String(h), check: algoNumCheck(h), placeholder: 'a whole number',
      explain: 'Its pre-order is ' + BST.preorder(t).join(' ') + '. The deepest node sits ' + h + ' edges below the root ' + keys[0] + '. The best any tree on ' + keys.length + ' keys can do is ' + BST.minHeight(keys.length) + '.' };
  } });

  /* BST pre-order */
  QZ_GEN.push({ topic: 'trees', make: function () {
    var keys = algoDistinct(qzInt(5, 7), 1, 50), t = BST.build(keys), pre = BST.preorder(t);
    return { topic: 'Traversals', prompt: 'Insert <code>' + keys.join(', ') + '</code> into an empty BST, in that order. List its <strong>pre-order</strong> traversal (node, then left subtree, then right).',
      answer: pre.join(', '), check: algoListCheck(pre), placeholder: 'the keys, comma-separated',
      explain: 'Pre-order: ' + pre.join(' ') + '. For comparison, in-order is ' + BST.inorder(t).join(' ') + ' — always sorted — and post-order is ' + BST.postorder(t).join(' ') + '.' };
  } });

  /* BST search path */
  QZ_GEN.push({ topic: 'trees', make: function () {
    var keys = algoDistinct(8, 1, 60), t = BST.build(keys);
    var x = Math.random() < 0.6 ? qzPick(keys) : qzInt(1, 60);
    var r = BST.search(t, x);
    return { topic: 'BST search', prompt: 'A BST is built by inserting <code>' + keys.join(', ') + '</code> in order. Searching for <strong>' + x + '</strong>, which keys are compared, in order?',
      answer: r.path.join(', '), check: algoListCheck(r.path), placeholder: 'keys in the order compared',
      explain: 'Start at the root and go left when the target is smaller, right when larger: ' + r.path.join(' → ') + (r.found ? ' — found.' : ' — then an empty subtree, so ' + x + ' is absent.') };
  } });
