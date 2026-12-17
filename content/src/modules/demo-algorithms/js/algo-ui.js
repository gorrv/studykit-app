  /* ============================================================
     ALGORITHMS — tool runners. Engines live in sort.js, growth.js and
     bst.js; this file only reads inputs and draws.
     ============================================================ */
  var ALGO_NAMES = { insertion: 'Insertion sort', selection: 'Selection sort', merge: 'Merge sort', quick: 'Quicksort' };

  function algoParseList(text, max) {
    var parts = String(text).split(/[\s,]+/).filter(Boolean);
    if (!parts.length) throw new Error('Type some whole numbers, separated by commas or spaces.');
    if (parts.length > max) throw new Error('At most ' + max + ' numbers, please — there are ' + parts.length + '.');
    return parts.map(function (p) {
      var v = Number(p);
      if (!Number.isInteger(v) || Math.abs(v) > 999) throw new Error('"' + p + '" is not a whole number between -999 and 999.');
      return v;
    });
  }
  function algoParseListSafe(t) { try { return algoParseList(t, 40); } catch (e) { return SORT.make('random', 12, 3); } }

  /* ---------- sorting visualiser ---------- */
  function sortVizPreset(sel) {
    var kind = sel.value;
    if (kind === 'custom') return;
    var inp = document.getElementById('sv-input');
    if (kind === 'example') inp.value = '7, 2, 9, 4, 4, 1, 8, 3';
    else inp.value = SORT.make(kind, 14, 1 + Math.floor(Math.random() * 1e6)).join(', ');
    sortViz();
  }
  function sortVizShuffle() {
    var a = algoParseListSafe(kitVal('sv-input'));
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    document.getElementById('sv-input').value = a.join(', ');
    sortViz();
  }

  function sortBarsSVG(fr) {
    var a = fr.a, n = a.length, W = 640, H = 230, pad = 8, top = 14, base = H - 30;
    var mx = Math.max.apply(null, a.concat([1])), mn = Math.min.apply(null, a.concat([0]));
    var span = (mx - mn) || 1, scale = (base - top) / span, zero = base + mn * scale;
    var bw = (W - 2 * pad) / n, gap = Math.min(4, bw * 0.15);
    var cls = function (i) {
      if (fr.swp && fr.swp.indexOf(i) >= 0) return ' swp';
      if (fr.cmp && fr.cmp.indexOf(i) >= 0) return ' cmp';
      if (fr.wr === i) return ' wr';
      if (fr.piv === i) return ' piv';
      if (fr.done[i]) return ' done';
      return '';
    };
    var s = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="the array as bars">';
    if (fr.range) {
      var x0 = pad + fr.range[0] * bw, x1 = pad + fr.range[1] * bw;
      s += '<path class="vz-range" d="M' + x0.toFixed(1) + ' ' + (base + 4) + ' v6 H' + x1.toFixed(1) + ' v-6"/>';
    }
    for (var i = 0; i < n; i++) {
      var v = a[i], h = Math.max(2, Math.abs(v) * scale), y = v >= 0 ? zero - h : zero;
      var out = fr.range && (i < fr.range[0] || i >= fr.range[1]) ? ' out' : '';
      s += '<rect class="vz-bar' + cls(i) + out + '" x="' + (pad + i * bw + gap / 2).toFixed(1) + '" y="' + y.toFixed(1) +
        '" width="' + (bw - gap).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"/>';
      if (n <= 24) s += '<text class="vz-barlab" x="' + (pad + i * bw + bw / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + v + '</text>';
    }
    return s + '</svg>';
  }

  function sortViz() {
    var out = document.getElementById('sv-output');
    var alg = kitVal('sv-alg') || 'insertion', a;
    try { a = algoParseList(kitVal('sv-input'), 40); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var r = SORT.run(alg, a, true);
    var total = r.frames.length;
    kitPlayer('sortViz', out, total, function (f) {
      var fr = r.frames[f];
      return '<div class="ix-canvas">' + sortBarsSVG(fr) + '</div>' +
        '<div class="vz-note">' + esc(fr.note) + '</div>' +
        '<div class="vz-stats">' +
        '<div class="vz-stat"><b>' + fr.c + '</b><span>comparisons</span></div>' +
        '<div class="vz-stat"><b>' + fr.w + '</b><span>writes</span></div>' +
        '<div class="vz-stat"><b>' + a.length + '</b><span>items</span></div>' +
        '<div class="vz-stat"><b>' + SORT.inversions(a) + '</b><span>inversions in input</span></div>' +
        '</div>';
    }, {
      sig: alg + '|' + a.join(','),
      label: function (f) { return ALGO_NAMES[alg] + ' · event <strong>' + (f + 1) + '</strong> of ' + total; },
      after: PLOT.legend([
        { cls: 'vz-s5 box', label: 'being compared' }, { cls: 'vz-s2 box', label: 'just swapped' },
        { cls: 'vz-s4 box', label: 'written (merge)' }, { cls: 'vz-s1 box', label: 'pivot / current minimum' }, { cls: 'vz-s3 box', label: 'in final place' }
      ]) + '<p class="tool-note">Whole run on this input: <strong>' + r.comparisons + '</strong> comparisons and <strong>' + r.writes +
        '</strong> array writes. Switch algorithm and keep the input to compare like with like.</p>'
    });
  }

  /* ---------- comparison-count experiment ---------- */
  var ALGO_CLS = { insertion: 'vz-s1', selection: 'vz-s4', merge: 'vz-s3', quick: 'vz-s2' };

  function sortCount() {
    var out = document.getElementById('sc-output');
    var n = kitNum('sc-n', 8, 512, 128), kind = kitVal('sc-kind') || 'random';
    var algs = SORT.names;
    var input = SORT.make(kind, n, 2024);
    var counts = algs.map(function (k) { return SORT.run(k, input, false).comparisons; });
    var nlogn = n * Math.log2(n), half = n * (n - 1) / 2;

    /* horizontal bars, scaled to the larger of the worst count and n(n-1)/2 */
    var W = 640, rowH = 30, L = 120, R = 74, yb = 10 + algs.length * rowH, H = yb + 28;
    var mx = Math.max(half, Math.max.apply(null, counts));
    var sx = function (v) { return L + v / mx * (W - L - R); };
    var s = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="comparison counts">';
    algs.forEach(function (k, i) {
      var y = 10 + i * rowH;
      s += '<text class="vz-hlab" x="' + (L - 8) + '" y="' + (y + 16) + '" text-anchor="end">' + ALGO_NAMES[k] + '</text>';
      s += '<rect class="vz-hbar ' + ALGO_CLS[k] + '" x="' + L + '" y="' + (y + 3) + '" width="' + Math.max(1, sx(counts[i]) - L).toFixed(1) + '" height="' + (rowH - 10) + '" rx="3"/>';
      s += '<text class="vz-hlab" x="' + (sx(counts[i]) + 6).toFixed(1) + '" y="' + (y + 16) + '">' + counts[i].toLocaleString('en-GB') + '</text>';
    });
    [[nlogn, 'n log₂ n', 'start'], [half, 'n(n−1)/2', 'end']].forEach(function (ref) {
      var x = sx(ref[0]).toFixed(1);
      s += '<line class="vz-vline" x1="' + x + '" x2="' + x + '" y1="6" y2="' + (yb + 2) + '"/>';
      s += '<text class="vz-vlab" x="' + x + '" y="' + (yb + 18) + '" text-anchor="' + ref[2] + '">' + ref[1] + '</text>';
    });
    s += '</svg>';

    /* the same experiment at sixteen sizes up to n */
    var sizes = [], step = Math.max(8, Math.round(n / 16 / 8) * 8);
    for (var m = 8; m < n; m += step) sizes.push(m);
    sizes.push(n);
    var series = algs.map(function () { return []; });
    sizes.forEach(function (m) {
      var inp = SORT.make(kind, m, 2024);
      algs.forEach(function (k, i) { series[i].push([m, SORT.run(k, inp, false).comparisons]); });
    });
    var ymax = Math.max(half, Math.max.apply(null, counts)) * 1.05;
    var chart = PLOT.chart({ id: 'sc-plot', W: 640, H: 260, x: [0, n], y: [0, ymax], xlabel: 'n', ylabel: 'comparisons', aria: 'comparisons against n',
      series: algs.map(function (k, i) { return { pts: series[i], cls: ALGO_CLS[k], dots: true }; }).concat([
        { pts: sizes.map(function (q) { return [q, q * Math.log2(q)]; }), cls: 'vz-s9', dash: true }
      ]) });

    var least = Math.min.apply(null, counts), best = algs[counts.indexOf(least)];
    out.innerHTML = '<div class="vz-box">' + s + '</div>' +
      '<div class="vz-box">' + chart + PLOT.legend(algs.map(function (k) { return { cls: ALGO_CLS[k], label: ALGO_NAMES[k] }; })
        .concat([{ cls: 'vz-s9', label: 'n log₂ n for reference' }])) + '</div>' +
      '<div class="verdict safe">n = ' + n + ', ' + esc(kind) + ' input: fewest comparisons — ' + ALGO_NAMES[best] +
      ' with ' + least.toLocaleString('en-GB') + '. For scale, n log₂ n ≈ ' + Math.round(nlogn).toLocaleString('en-GB') +
      ' and n(n−1)/2 = ' + half.toLocaleString('en-GB') + '.</div>';
  }

  /* ---------- growth plot ---------- */
  function growthFmt(x) {
    if (!Number.isFinite(x)) return '> 10³⁰⁸';
    if (x >= 1e9) return x.toExponential(2);
    return (Math.round(x * 100) / 100).toLocaleString('en-GB');
  }

  function growthPlot() {
    var out = document.getElementById('gp-output');
    var nmax = kitNum('gp-max', 4, 200, 30), logY = kitOn('gp-log');
    var on = GROWTH.FNS.filter(function (f) { return kitOn('gp-' + f.key); });
    if (!on.length) { out.innerHTML = '<div class="vz-note">Tick at least one function to draw it.</div>'; return; }
    var clsOf = function (f) { return 'vz-s' + (GROWTH.FNS.indexOf(f) + 1); };
    var pts = function (f) {
      var a = [];
      for (var i = 0; i <= 120; i++) { var n = 1 + (nmax - 1) * i / 120; a.push([n, f.f(n)]); }
      return a;
    };
    var ends = on.map(function (f) { return f.f(nmax); }).sort(function (x, y) { return x - y; });
    var ymax;
    if (logY) ymax = Math.min(ends[ends.length - 1], 1e300);
    else {
      /* On a linear axis one exploding curve flattens the rest, so cap the
         axis near the runner-up and let the leader run off the top. */
      ymax = ends.length > 1 && ends[ends.length - 1] > 20 * ends[ends.length - 2] ? ends[ends.length - 2] * 1.6 : ends[ends.length - 1] * 1.05;
    }
    var chart = PLOT.chart({ id: 'gp-plot', W: 640, H: 300, x: [1, nmax], y: [logY ? 1 : 0, Math.max(ymax, 2)], logY: logY,
      xlabel: 'n', ylabel: logY ? 'steps (log scale)' : 'steps', aria: 'growth curves',
      series: on.map(function (f) { return { pts: pts(f), cls: clsOf(f) }; }) });
    var rows = on.map(function (f) {
      var v = f.f(nmax), v2 = f.f(2 * nmax), ratio = v2 / v;
      return '<tr><td class="l"><span class="vz-sw ' + clsOf(f) + '"></span> ' + f.tex + '</td><td>' + growthFmt(v) +
        '</td><td>' + growthFmt(v2) + '</td><td>' + (Number.isFinite(ratio) ? '×' + growthFmt(ratio) : 'astronomical') + '</td></tr>';
    }).join('');
    out.innerHTML = '<div class="vz-box">' + chart + PLOT.legend(on.map(function (f) { return { cls: clsOf(f), label: f.tex }; })) + '</div>' +
      '<table class="trace-table"><tr><th class="l">f(n)</th><th>at n = ' + nmax + '</th><th>at n = ' + (2 * nmax) + '</th><th>doubling n multiplies it by</th></tr>' + rows + '</table>' +
      (logY ? '<p class="tool-note">On a log axis a constant multiple is a constant vertical shift, so only the <em>shape</em> of each curve is left — which is exactly what big-O keeps.</p>'
            : '<p class="tool-note">On a linear axis the fastest curve flattens everything else. Tick <strong>log scale</strong> to see them all at once.</p>');
  }

  /* ---------- constant factors and the crossover ---------- */
  function crossTool() {
    var out = document.getElementById('cx-output');
    var fa = kitVal('cx-fa') || 'n2', fb = kitVal('cx-fb') || 'nlogn';
    var ca = kitNum('cx-ca', 1, 100, 1), cb = kitNum('cx-cb', 1, 100, 20);
    var A = GROWTH.BY[fa], B = GROWTH.BY[fb];
    var n0 = GROWTH.crossover(fa, ca, fb, cb, 20000);   // from here on, A costs at least as much as B
    var nmax = Math.max(16, Math.min(20000, n0 ? Math.ceil(n0 * 2.2) : 200));
    var pts = function (F, c) { var a = []; for (var i = 0; i <= 160; i++) { var n = 1 + (nmax - 1) * i / 160; a.push([n, c * F.f(n)]); } return a; };
    var yTop = Math.max(ca * A.f(nmax), cb * B.f(nmax));
    if (!Number.isFinite(yTop) || yTop > 1e12) yTop = Math.min(ca * A.f(nmax), cb * B.f(nmax)) * 3;
    var chart = PLOT.chart({ id: 'cx-plot', W: 640, H: 280, x: [1, nmax], y: [0, Math.max(yTop, 1) * 1.05], xlabel: 'n', ylabel: 'cost', aria: 'two cost curves',
      series: [{ pts: pts(A, ca), cls: 'vz-s2' }, { pts: pts(B, cb), cls: 'vz-s1' }],
      vlines: n0 && n0 > 2 ? [{ x: n0, label: 'n₀ = ' + n0 }] : [] });
    var verdict;
    if (fa === fb) verdict = '<div class="verdict warn">Same growth rate: the constants decide everything, at every n, and neither curve ever overtakes the other.</div>';
    else if (n0 === null) verdict = '<div class="verdict warn">A costs less than B all the way to n = 20,000. Either A grows more slowly, or the constants have pushed the crossover off this chart.</div>';
    else if (n0 <= 2) verdict = '<div class="verdict safe">B is no more expensive than A from the very start.</div>';
    else verdict = '<div class="verdict safe">A = ' + ca + '·' + A.tex + ' is cheaper while n &lt; ' + n0 + '. From n₀ = ' + n0 + ' on, B = ' + cb + '·' + B.tex +
      ' is never more expensive again. That threshold is the n₀ in the definition of big-O.</div>';
    out.innerHTML = '<div class="vz-box">' + chart + PLOT.legend([{ cls: 'vz-s2', label: 'A = ' + ca + '·' + A.tex }, { cls: 'vz-s1', label: 'B = ' + cb + '·' + B.tex }]) + '</div>' + verdict;
  }

  /* ---------- binary search ---------- */
  function bsearchTool() {
    var out = document.getElementById('bs-output');
    var n = kitNum('bs-n', 1, 48, 24), q = String(kitVal('bs-x')).trim(), x = Number(q);
    if (q === '' || !Number.isFinite(x)) { out.innerHTML = kitErr('The target must be a number.'); return; }
    var a = []; for (var i = 0; i < n; i++) a.push(3 * i + 2);
    var r = GROWTH.bsearch(a, x), total = r.probes.length;
    var used = r.probes.filter(function (p) { return p.rel !== 'empty'; }).length;
    kitPlayer('bsearchTool', out, total, function (f) {
      var p = r.probes[f];
      var cells = a.map(function (v, i) {
        var c = 'vz-cell sub';
        if (p.mid === i) c += ' here'; else if (i < p.lo || i > p.hi) c += ' read';
        return '<div class="' + c + '"><span class="vz-cap">' + i + '</span>' + v + '</div>';
      }).join('');
      var note = p.rel === 'empty' ? 'lo = ' + p.lo + ' is past hi = ' + p.hi + ': nothing is left to look at, so ' + x + ' is not in the array.'
        : 'Candidates: indices ' + p.lo + '…' + p.hi + ' (' + (p.hi - p.lo + 1) + ' left). Probe the middle, index ' + p.mid + ', which holds ' + p.v + '. ' +
          (p.rel === 'eq' ? 'Found it.' : p.rel === 'lt' ? p.v + ' < ' + x + ', so everything up to index ' + p.mid + ' is too small.' : p.v + ' > ' + x + ', so everything from index ' + p.mid + ' on is too big.');
      return '<div class="vz-tape">' + cells + '</div><div class="vz-note">' + esc(note) + '</div>';
    }, {
      sig: n + '|' + x,
      label: function (f) { return 'probe <strong>' + (f + 1) + '</strong> of ' + total; },
      after: '<div class="vz-stats"><div class="vz-stat ' + (r.found ? 'good' : 'bad') + '"><b>' + (r.found ? 'index ' + r.index : 'absent') + '</b><span>result</span></div>' +
        '<div class="vz-stat"><b>' + used + '</b><span>probes used</span></div>' +
        '<div class="vz-stat"><b>' + GROWTH.worstProbes(n) + '</b><span>worst case ⌊log₂ n⌋+1</span></div>' +
        '<div class="vz-stat"><b>' + n + '</b><span>linear scan, worst</span></div></div>'
    });
  }

  /* ---------- BST: build by insertion ---------- */
  function bstPreset(sel) {
    var k = sel.value, inp = document.getElementById('bt-keys');
    if (k === 'custom') return;
    var sorted = [5, 12, 18, 23, 31, 37, 44, 50, 58, 63, 71, 79, 86, 92, 97];
    var v;
    if (k === 'sorted') v = sorted.slice(0, 9);
    else if (k === 'balanced') v = BST.balancedOrder(sorted);
    else if (k === 'zigzag') v = [50, 10, 90, 20, 80, 30, 70, 40, 60];
    else {
      var rnd = kitRng(Math.floor(Math.random() * 1e6) + 1);
      v = sorted.slice();
      for (var i = v.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = v[i]; v[i] = v[j]; v[j] = t; }
      v = v.slice(0, 11);
    }
    inp.value = v.join(', ');
    bstBuild();
  }

  function bstSVG(root, opts) {
    var nodes = BST.layout(root);
    if (!nodes.length) return '<div class="vz-note">The tree is empty.</div>';
    var maxX = nodes.length - 1, maxY = Math.max.apply(null, nodes.map(function (n) { return n.y; }));
    var W = Math.max(360, nodes.length * 44 + 40), H = maxY * 60 + 56;
    var px = function (n) { return 24 + (maxX ? n.x / maxX : 0.5) * (W - 48); }, py = function (n) { return 26 + n.y * 60; };
    var at = {}; nodes.forEach(function (n) { at[n.k] = n; });
    var path = {}; (opts.path || []).forEach(function (k) { path[k] = 1; });
    var s = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" style="max-width:' + W + 'px; margin:0 auto" role="img" aria-label="binary search tree">';
    nodes.forEach(function (n) {
      if (n.parent === null) return;
      var p = at[n.parent], on = path[n.parent] && (path[n.k] || n.k === opts.fresh);
      s += '<line class="vz-edge' + (on ? ' path' : '') + '" x1="' + px(p).toFixed(1) + '" y1="' + py(p) + '" x2="' + px(n).toFixed(1) + '" y2="' + py(n) + '"/>';
    });
    nodes.forEach(function (n) {
      var c = 'vz-node';
      if (n.k === opts.fresh) c += ' new';
      else if (n.k === opts.hit) c += ' hit';
      else if (path[n.k]) c += ' path';
      s += '<circle class="' + c + '" cx="' + px(n).toFixed(1) + '" cy="' + py(n) + '" r="16"/>' +
        '<text class="vz-ntext' + (n.k === opts.fresh ? ' inv' : '') + '" x="' + px(n).toFixed(1) + '" y="' + (py(n) + 4) + '" text-anchor="middle">' + n.k + '</text>';
    });
    return s + '</svg>';
  }

  function bstBuild() {
    var out = document.getElementById('bt-output'), keys;
    try { keys = algoParseList(kitVal('bt-keys'), 31); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var q = String(kitVal('bt-find')).trim(), find = q === '' ? null : Number(q);
    if (find !== null && !Number.isFinite(find)) { out.innerHTML = kitErr('The key to find must be a number.'); return; }

    /* One frame per insertion, plus one for the search. */
    var frames = [], root = null;
    keys.forEach(function (k) {
      var r = BST.insert(root, k); root = r.root;
      frames.push({ key: k, path: r.path, added: r.added,
        note: r.added ? 'Insert ' + k + (r.path.length ? ': compare with ' + r.path.join(' → ') + ', then hang it on as a new leaf.' : ': the tree is empty, so it becomes the root.')
                      : k + ' is already in the tree (found after ' + r.path.length + ' comparisons), so nothing changes.' });
    });
    var finalRoot = BST.build(keys);
    if (find !== null) {
      var sr = BST.search(finalRoot, find);
      frames.push({ search: true, path: sr.path, found: sr.found,
        note: 'Search for ' + find + ': ' + sr.path.join(' → ') + (sr.found ? ' — found after ' + sr.path.length + ' comparisons.' : ' — then fall off the tree after ' + sr.path.length + ' comparisons, so it is absent.') });
    }
    var total = frames.length;
    var n = BST.size(finalRoot), h = BST.height(finalRoot);
    kitPlayer('bstBuild', out, total, function (f) {
      var fr = frames[f];
      var t = fr.search ? finalRoot : BST.build(keys.slice(0, f + 1));
      var svg = bstSVG(t, fr.search ? { path: fr.path, hit: fr.found ? find : null }
                                    : { path: fr.path, fresh: fr.added ? fr.key : null, hit: fr.added ? null : fr.key });
      return '<div class="ix-canvas">' + svg + '</div><div class="vz-note">' + esc(fr.note) + '</div>';
    }, {
      sig: keys.join(',') + '|' + find, start: 'last',
      label: function (f) { return frames[f].search ? 'the search' : 'insertion <strong>' + (f + 1) + '</strong> of ' + keys.length; },
      after: '<div class="vz-stats"><div class="vz-stat"><b>' + n + '</b><span>keys</span></div>' +
        '<div class="vz-stat ' + (h > 2 * Math.max(1, BST.minHeight(n)) ? 'bad' : 'good') + '"><b>' + h + '</b><span>height</span></div>' +
        '<div class="vz-stat"><b>' + BST.minHeight(n) + '</b><span>best possible</span></div>' +
        '<div class="vz-stat"><b>' + (n ? (BST.depthSum(finalRoot) / n).toFixed(2) : '0') + '</b><span>average depth</span></div></div>' +
        '<table class="trace-table"><tr><th class="l">traversal</th><th class="l">order</th></tr>' +
        '<tr><td class="l">in-order</td><td class="l vz-mono">' + BST.inorder(finalRoot).join(' ') + '</td></tr>' +
        '<tr><td class="l">pre-order</td><td class="l vz-mono">' + BST.preorder(finalRoot).join(' ') + '</td></tr>' +
        '<tr><td class="l">post-order</td><td class="l vz-mono">' + BST.postorder(finalRoot).join(' ') + '</td></tr></table>'
    });
  }

  /* ---------- BST: how tall is a random tree? ---------- */
  function bstShape() {
    var out = document.getElementById('bh-output');
    var n = kitNum('bh-n', 4, 255, 63), trials = kitNum('bh-t', 50, 1000, 300);
    var rnd = kitRng(n * 7919 + trials), hist = {}, sum = 0, worst = 0, best = 1e9;
    var base = []; for (var i = 1; i <= n; i++) base.push(i);
    for (var t = 0; t < trials; t++) {
      var a = base.slice();
      for (var j = n - 1; j > 0; j--) { var r = Math.floor(rnd() * (j + 1)); var tmp = a[j]; a[j] = a[r]; a[r] = tmp; }
      var h = BST.height(BST.build(a));
      hist[h] = (hist[h] || 0) + 1; sum += h; worst = Math.max(worst, h); best = Math.min(best, h);
    }
    var lo = BST.minHeight(n), hiH = Math.max(worst + 1, lo + 6);
    var mxC = Math.max.apply(null, Object.keys(hist).map(function (k) { return hist[k]; }));
    var W = 640, H = 220, L = 20, R = 10, T = 18, B = 36;
    var bw = (W - L - R) / (hiH - lo + 1), every = Math.max(1, Math.round((hiH - lo) / 14));
    var s = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="histogram of tree heights">';
    for (var hh = lo; hh <= hiH; hh++) {
      var c = hist[hh] || 0, bh = c / mxC * (H - T - B), x = L + (hh - lo) * bw;
      if (c) s += '<rect class="vz-bar" x="' + (x + 2).toFixed(1) + '" y="' + (H - B - bh).toFixed(1) + '" width="' + Math.max(1, bw - 4).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2"/>';
      if ((hh - lo) % every === 0) s += '<text class="vz-tick" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - B + 15) + '" text-anchor="middle">' + hh + '</text>';
    }
    s += '<line class="vz-axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/>';
    s += '<text class="vz-axlab" x="' + ((L + W) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">tree height (number of trees at each height)</text>';
    s += '<text class="vz-vlab" x="' + (L + 4) + '" y="' + (T - 4) + '">← best possible: ' + lo + '</text>';
    s += '</svg>';
    out.innerHTML = '<div class="vz-box">' + s + '</div>' +
      '<div class="vz-stats"><div class="vz-stat"><b>' + (sum / trials).toFixed(2) + '</b><span>mean height</span></div>' +
      '<div class="vz-stat"><b>' + best + '–' + worst + '</b><span>range seen</span></div>' +
      '<div class="vz-stat good"><b>' + lo + '</b><span>perfectly balanced</span></div>' +
      '<div class="vz-stat bad"><b>' + (n - 1) + '</b><span>sorted input</span></div></div>' +
      '<p class="tool-note">' + trials + ' random insertion orders of the keys 1…' + n + '. The heights bunch up a small constant factor above log₂ n ≈ ' +
      Math.log2(n).toFixed(1) + ' — nowhere near the n − 1 = ' + (n - 1) + ' that sorted input produces.</p>';
  }
