  /* ============================================================
     DERIV — Brzozowski derivatives.

     The derivative of a language L by a symbol c is { w : cw ∈ L } —
     what is left to match after reading c. For regular expressions it
     can be computed syntactically, and a word matches r exactly when the
     expression left after taking the derivative by each of its symbols
     in turn is nullable (accepts ε). No automaton is ever built.

     The smart constructors simplify as they go (∅ and ε identities,
     duplicate alternatives, nested stars). Without them the expressions
     grow with every step; with them, a given expression has only finitely
     many distinct derivatives.
     ============================================================ */
  var DERIV = (function () {
    var EPS = REGEX.EPS, EMPTY = REGEX.EMPTY;

    function nullable(r) {
      switch (r.t) {
        case 'eps': case 'star': case 'opt': return true;
        case 'empty': case 'chr': return false;
        case 'plus': return nullable(r.a);
        case 'alt': return nullable(r.a) || nullable(r.b);
        case 'cat': return nullable(r.a) && nullable(r.b);
      }
      throw new Error('bad node');
    }

    /* Smart constructors. */
    function alt(a, b) {
      var parts = [];
      (function flat(x) { if (x.t === 'alt') { flat(x.a); flat(x.b); } else if (x.t !== 'empty') parts.push(x); })({ t: 'alt', a: a, b: b });
      var seen = {}, uniq = [];
      parts.forEach(function (p) { var k = REGEX.show(p); if (!seen[k]) { seen[k] = 1; uniq.push(p); } });
      uniq.sort(function (x, y) { var a1 = REGEX.show(x), b1 = REGEX.show(y); return a1 < b1 ? -1 : a1 > b1 ? 1 : 0; });
      /* ε is redundant next to anything that is already nullable */
      if (uniq.length > 1 && uniq.some(function (p) { return p.t !== 'eps' && nullable(p); })) uniq = uniq.filter(function (p) { return p.t !== 'eps'; });
      if (!uniq.length) return EMPTY;
      return uniq.reduce(function (x, y) { return { t: 'alt', a: x, b: y }; });
    }
    function cat(a, b) {
      if (a.t === 'empty' || b.t === 'empty') return EMPTY;
      if (a.t === 'eps') return b;
      if (b.t === 'eps') return a;
      if (a.t === 'cat') return cat(a.a, cat(a.b, b));      // keep concatenations right-nested
      return { t: 'cat', a: a, b: b };
    }
    function star(a) {
      if (a.t === 'empty' || a.t === 'eps') return EPS;
      if (a.t === 'star') return a;
      return { t: 'star', a: a };
    }

    function d(r, c) {
      switch (r.t) {
        case 'eps': case 'empty': return EMPTY;
        case 'chr': return r.c === c ? EPS : EMPTY;
        case 'alt': return alt(d(r.a, c), d(r.b, c));
        case 'cat': return nullable(r.a) ? alt(cat(d(r.a, c), r.b), d(r.b, c)) : cat(d(r.a, c), r.b);
        case 'star': return cat(d(r.a, c), star(r.a));
        case 'plus': return cat(d(r.a, c), star(r.a));
        case 'opt': return d(r.a, c);
      }
      throw new Error('bad node');
    }

    /* Simplify an arbitrary AST bottom-up with the same constructors. */
    function simplify(r) {
      switch (r.t) {
        case 'alt': return alt(simplify(r.a), simplify(r.b));
        case 'cat': return cat(simplify(r.a), simplify(r.b));
        case 'star': return star(simplify(r.a));
        case 'plus': var p = simplify(r.a); return p.t === 'empty' ? EMPTY : p.t === 'eps' ? EPS : { t: 'plus', a: p };
        case 'opt': var o = simplify(r.a); return nullable(o) ? o : alt(EPS, o);
        default: return r;
      }
    }

    function match(r, word) {
      var cur = simplify(r), steps = [{ c: null, r: cur, nullable: nullable(cur) }];
      for (var i = 0; i < word.length; i++) {
        cur = d(cur, word[i]);
        steps.push({ c: word[i], r: cur, nullable: nullable(cur) });
      }
      return { steps: steps, accepted: nullable(cur) };
    }

    return { nullable: nullable, d: d, simplify: simplify, match: match, alt: alt, cat: cat, star: star };
  })();
