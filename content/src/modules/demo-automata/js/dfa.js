  /* ============================================================
     DFA — subset construction, minimisation, running, enumeration and
     equivalence.

     A DFA: { n, start:0, alpha:[symbols], delta:[{sym: state}], accept:[bool],
              sets:[[nfa states]] (subset construction only) }
     Every DFA here is complete: a missing transition goes to an explicit
     dead state, which the subset construction meets as the empty set.
     ============================================================ */
  var DFA = (function () {
    function key(set) { return set.join(','); }

    /* Subset construction. `steps` records every (state, symbol) pair in
       the order the worklist handled it, for the step-through. */
    function subset(nfa, alpha) {
      var start = NFA.closure(nfa, [nfa.start]);
      var sets = [start], index = {}, delta = [], steps = [];
      index[key(start)] = 0;
      for (var i = 0; i < sets.length; i++) {
        delta.push({});
        for (var k = 0; k < alpha.length; k++) {
          var c = alpha[k], mv = NFA.move(nfa, sets[i], c), cl = NFA.closure(nfa, mv), j = index[key(cl)], fresh = false;
          if (j === undefined) { j = sets.length; index[key(cl)] = j; sets.push(cl); fresh = true; }
          delta[i][c] = j;
          steps.push({ from: i, c: c, move: mv, set: cl, to: j, fresh: fresh });
        }
      }
      return {
        n: sets.length, start: 0, alpha: alpha.slice(), delta: delta, sets: sets, steps: steps,
        accept: sets.map(function (s) { return s.indexOf(nfa.accept) >= 0; })
      };
    }

    function fromRegex(src, alpha) {
      var ast = REGEX.parse(src), nfa = NFA.thompson(ast);
      return subset(nfa, alpha || REGEX.alphabet(ast));
    }

    /* Moore's algorithm: start from {accepting, rejecting} and split blocks
       until no block contains two states that disagree on where a symbol
       sends them. Returns the quotient DFA, renumbered breadth-first, plus
       how many refinement rounds it took. */
    function minimize(d) {
      var block = d.accept.map(function (a) { return a ? 1 : 0; });
      if (d.accept.every(function (a) { return a; }) || d.accept.every(function (a) { return !a; })) block = block.map(function () { return 0; });
      var rounds = 0;
      for (;;) {
        var sig = {}, next = [];
        for (var q = 0; q < d.n; q++) {
          var s = block[q] + '|' + d.alpha.map(function (c) { return block[d.delta[q][c]]; }).join(',');
          if (sig[s] === undefined) sig[s] = Object.keys(sig).length;
          next.push(sig[s]);
        }
        rounds++;
        var before = new Set(block).size, after = new Set(next).size;
        block = next;
        if (after === before) break;
      }
      /* renumber blocks breadth-first from the start */
      var map = {}, order = [block[d.start]], rep = {};
      for (var q2 = 0; q2 < d.n; q2++) if (rep[block[q2]] === undefined) rep[block[q2]] = q2;
      map[block[d.start]] = 0;
      for (var k = 0; k < order.length; k++) {
        var r = rep[order[k]];
        d.alpha.forEach(function (c) {
          var b = block[d.delta[r][c]];
          if (map[b] === undefined) { map[b] = order.length; order.push(b); }
        });
      }
      var delta = order.map(function (b) {
        var row = {}; d.alpha.forEach(function (c) { row[c] = map[block[d.delta[rep[b]][c]]]; }); return row;
      });
      return {
        n: order.length, start: 0, alpha: d.alpha.slice(), delta: delta, rounds: rounds,
        accept: order.map(function (b) { return d.accept[rep[b]]; }),
        groups: order.map(function (b) { var g = []; for (var q3 = 0; q3 < d.n; q3++) if (block[q3] === b) g.push(q3); return g; })
      };
    }

    /* Path of states while reading `word`. A symbol outside the alphabet
       falls straight into rejection (path ends with null). */
    function run(d, word) {
      var path = [d.start], q = d.start;
      for (var i = 0; i < word.length; i++) {
        q = d.delta[q] && d.delta[q][word[i]] !== undefined ? d.delta[q][word[i]] : null;
        path.push(q);
        if (q === null) break;
      }
      return { path: path, accepted: q !== null && path.length === word.length + 1 && d.accept[q] };
    }

    /* A state is dead if no accepting state is reachable from it. */
    function deadStates(d) {
      var live = d.accept.slice(), changed = true;
      while (changed) {
        changed = false;
        for (var q = 0; q < d.n; q++) {
          if (live[q]) continue;
          for (var k = 0; k < d.alpha.length; k++) if (live[d.delta[q][d.alpha[k]]]) { live[q] = true; changed = true; break; }
        }
      }
      return live.map(function (l) { return !l; });
    }

    /* The first `count` accepted words in shortlex order (shorter first,
       then alphabetical), searching up to length maxLen. */
    function enumerate(d, count, maxLen) {
      var out = [], dead = deadStates(d), layer = [{ w: '', q: d.start }];
      for (var len = 0; len <= maxLen && out.length < count; len++) {
        var next = [];
        for (var i = 0; i < layer.length && out.length < count; i++) {
          if (d.accept[layer[i].q]) out.push(layer[i].w);
        }
        if (len === maxLen) break;
        layer.forEach(function (x) {
          d.alpha.forEach(function (c) { var q = d.delta[x.q][c]; if (!dead[q]) next.push({ w: x.w + c, q: q }); });
        });
        if (next.length > 20000) next = next.slice(0, 20000);
        layer = next;
      }
      return out;
    }

    /* Shortest word on which two complete DFAs over the same alphabet
       disagree, or null if they accept the same language. */
    function distinguish(d1, d2) {
      var alpha = d1.alpha, seen = {}, queue = [{ a: d1.start, b: d2.start, w: '' }];
      seen[d1.start + ',' + d2.start] = 1;
      for (var i = 0; i < queue.length; i++) {
        var x = queue[i];
        if (d1.accept[x.a] !== d2.accept[x.b]) return { word: x.w, first: d1.accept[x.a] };
        for (var k = 0; k < alpha.length; k++) {
          var a = d1.delta[x.a][alpha[k]], b = d2.delta[x.b][alpha[k]], kk = a + ',' + b;
          if (!seen[kk]) { seen[kk] = 1; queue.push({ a: a, b: b, w: x.w + alpha[k] }); }
        }
      }
      return null;
    }

    return { subset: subset, fromRegex: fromRegex, minimize: minimize, run: run, deadStates: deadStates,
             enumerate: enumerate, distinguish: distinguish };
  })();
