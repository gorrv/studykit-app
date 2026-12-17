  /* ============================================================
     REGEX — parser and printer for a small regular-expression syntax.

       letters a–z and digits 0–9    a single symbol
       ε                             the empty word
       ∅                             the empty language
       r|s   rs   r*   r+   r?   (r) union, concatenation, star, plus, optional

     Precedence, loosest first: |, then concatenation, then the postfix
     operators. An empty alternative, as in (a|), means ε.

     AST nodes: {t:'eps'} {t:'empty'} {t:'chr',c} {t:'alt',a,b}
                {t:'cat',a,b} {t:'star',a} {t:'plus',a} {t:'opt',a}
     ============================================================ */
  var REGEX = (function () {
    var EPS = { t: 'eps' }, EMPTY = { t: 'empty' };

    function parse(src) {
      var s = String(src).replace(/\s+/g, ''), i = 0;
      if (s.length > 80) throw new Error('Keep expressions under 80 symbols.');
      function peek() { return s[i]; }
      function fail(msg) { throw new Error(msg + ' (at position ' + (i + 1) + ')'); }
      function alt() {
        var left = cat();
        while (peek() === '|') { i++; left = { t: 'alt', a: left, b: cat() }; }
        return left;
      }
      function cat() {
        var parts = [];
        while (i < s.length && peek() !== '|' && peek() !== ')') parts.push(post());
        if (!parts.length) return EPS;
        return parts.reduce(function (x, y) { return { t: 'cat', a: x, b: y }; });
      }
      function post() {
        var a = atom();
        while (peek() === '*' || peek() === '+' || peek() === '?') {
          var op = s[i++];
          a = { t: op === '*' ? 'star' : op === '+' ? 'plus' : 'opt', a: a };
        }
        return a;
      }
      function atom() {
        var c = peek();
        if (c === '(') { i++; var r = alt(); if (peek() !== ')') fail('Missing a closing bracket'); i++; return r; }
        if (c === 'ε') { i++; return EPS; }
        if (c === '∅') { i++; return EMPTY; }
        if (/^[a-z0-9]$/.test(c || '')) { i++; return { t: 'chr', c: c }; }
        if (c === '*' || c === '+' || c === '?') fail('"' + c + '" has nothing to apply to');
        if (c === ')') fail('Unexpected closing bracket');
        fail('"' + c + '" is not allowed — use letters, digits, ε, ∅, | * + ? and brackets');
      }
      var r = alt();
      if (i < s.length) fail(s[i] === ')' ? 'Unexpected closing bracket' : 'Unexpected "' + s[i] + '"');
      return r;
    }

    var PREC = { alt: 0, cat: 1, star: 2, plus: 2, opt: 2, chr: 3, eps: 3, empty: 3 };
    function show(r) {
      function wrap(x, min) { var t = show(x); return PREC[x.t] < min ? '(' + t + ')' : t; }
      switch (r.t) {
        case 'eps': return 'ε';
        case 'empty': return '∅';
        case 'chr': return r.c;
        case 'alt': return wrap(r.a, 0) + '|' + wrap(r.b, 0);
        case 'cat': return wrap(r.a, 1) + wrap(r.b, 1);
        case 'star': return wrap(r.a, 3) + '*';
        case 'plus': return wrap(r.a, 3) + '+';
        case 'opt': return wrap(r.a, 3) + '?';
      }
      throw new Error('bad node ' + r.t);
    }

    function alphabet(r) {
      var seen = {};
      (function walk(x) {
        if (x.t === 'chr') seen[x.c] = 1;
        if (x.a) walk(x.a);
        if (x.b) walk(x.b);
      })(r);
      return Object.keys(seen).sort();
    }

    function size(r) { return 1 + (r.a ? size(r.a) : 0) + (r.b ? size(r.b) : 0); }

    return { parse: parse, show: show, alphabet: alphabet, size: size, EPS: EPS, EMPTY: EMPTY };
  })();
