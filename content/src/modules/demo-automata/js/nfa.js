  /* ============================================================
     NFA — Thompson's construction and NFA simulation.

     Every sub-expression becomes a fragment with one start and one
     accepting state; fragments are glued with ε-moves and never merged,
     so the state count follows the expression's shape exactly:
       symbol, ε, ∅ → 2      rs → |r| + |s|
       r|s → |r| + |s| + 2   r*, r+, r? → |r| + 2

     An NFA: { n, start, accept, edges:[{from, to, c}] } with c === null
     for an ε-move. States are renumbered breadth-first from the start, so
     q0 is always the start state and the numbering reads left to right.
     ============================================================ */
  var NFA = (function () {
    function thompson(ast) {
      var n = 0, edges = [];
      function st() { return n++; }
      function e(a, b, c) { edges.push({ from: a, to: b, c: c === undefined ? null : c }); }
      function frag(r) {
        var s, f, x, y;
        switch (r.t) {
          case 'chr': s = st(); f = st(); e(s, f, r.c); return [s, f];
          case 'eps': s = st(); f = st(); e(s, f); return [s, f];
          case 'empty': s = st(); f = st(); return [s, f];
          case 'cat': x = frag(r.a); y = frag(r.b); e(x[1], y[0]); return [x[0], y[1]];
          case 'alt':
            s = st(); x = frag(r.a); y = frag(r.b); f = st();
            e(s, x[0]); e(s, y[0]); e(x[1], f); e(y[1], f); return [s, f];
          case 'star': case 'plus': case 'opt':
            s = st(); x = frag(r.a); f = st();
            e(s, x[0]); e(x[1], f);
            if (r.t !== 'plus') e(s, f);
            if (r.t !== 'opt') e(x[1], x[0]);
            return [s, f];
        }
        throw new Error('bad node');
      }
      var se = frag(ast);
      return renumber({ n: n, start: se[0], accept: se[1], edges: edges });
    }

    /* Breadth-first renumbering from the start state. */
    function renumber(m) {
      var map = {}, order = [m.start], k = 0;
      map[m.start] = 0;
      while (k < order.length) {
        var q = order[k++];
        m.edges.forEach(function (ed) {
          if (ed.from === q && map[ed.to] === undefined) { map[ed.to] = order.length; order.push(ed.to); }
        });
      }
      for (var q2 = 0; q2 < m.n; q2++) if (map[q2] === undefined) { map[q2] = order.length; order.push(q2); }
      return {
        n: m.n, start: 0, accept: map[m.accept],
        edges: m.edges.map(function (ed) { return { from: map[ed.from], to: map[ed.to], c: ed.c }; })
      };
    }

    /* ε-closure of a set of states, returned sorted. */
    function closure(m, set) {
      var seen = {}, stack = [];
      set.forEach(function (q) { if (!seen[q]) { seen[q] = 1; stack.push(q); } });
      while (stack.length) {
        var q = stack.pop();
        m.edges.forEach(function (ed) {
          if (ed.from === q && ed.c === null && !seen[ed.to]) { seen[ed.to] = 1; stack.push(ed.to); }
        });
      }
      return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
    }

    /* States reachable from `set` by one c-move (no closure). */
    function move(m, set, c) {
      var seen = {};
      m.edges.forEach(function (ed) { if (ed.c === c && set.indexOf(ed.from) >= 0) seen[ed.to] = 1; });
      return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
    }

    /* Run on a word. Returns one entry per prefix: the active set after
       reading it, and the edges used to get there. */
    function simulate(m, word) {
      var cur = closure(m, [m.start]);
      var trace = [{ read: '', set: cur, used: [] }];
      for (var i = 0; i < word.length; i++) {
        var c = word[i];
        var used = m.edges.filter(function (ed) { return ed.c === c && cur.indexOf(ed.from) >= 0; });
        cur = closure(m, move(m, cur, c));
        trace.push({ read: word.slice(0, i + 1), set: cur, used: used });
      }
      return { trace: trace, accepted: cur.indexOf(m.accept) >= 0 };
    }

    /* The state count the construction is guaranteed to produce. */
    function predictSize(ast) {
      switch (ast.t) {
        case 'chr': case 'eps': case 'empty': return 2;
        case 'cat': return predictSize(ast.a) + predictSize(ast.b);
        case 'alt': return predictSize(ast.a) + predictSize(ast.b) + 2;
        default: return predictSize(ast.a) + 2;
      }
    }

    return { thompson: thompson, closure: closure, move: move, simulate: simulate, predictSize: predictSize };
  })();
