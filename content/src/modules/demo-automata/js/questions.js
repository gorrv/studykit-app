  /* ============================================================
     QUESTION BANK — expressions are generated at random over {a, b},
     and every answer comes from the engines the tools run.
     ============================================================ */
  function auRandRegex(depth) {
    if (depth <= 0 || Math.random() < 0.25) return { t: 'chr', c: qzPick(['a', 'b']) };
    var k = Math.random();
    if (k < 0.4) return { t: 'cat', a: auRandRegex(depth - 1), b: auRandRegex(depth - 1) };
    if (k < 0.7) return { t: 'alt', a: auRandRegex(depth - 1), b: auRandRegex(depth - 1) };
    if (k < 0.9) return { t: 'star', a: auRandRegex(depth - 1) };
    return { t: 'opt', a: auRandRegex(depth - 1) };
  }
  /* A random expression that mentions both symbols and is not trivially small. */
  function auGoodRegex() {
    for (var i = 0; i < 200; i++) {
      var r = auRandRegex(3), s = REGEX.show(r);
      if (REGEX.size(r) >= 5 && s.length <= 14 && REGEX.alphabet(r).length === 2) return REGEX.parse(s);
    }
    return REGEX.parse('(a|b)*b');
  }
  function auRandWord(maxLen) {
    var n = qzInt(0, maxLen), w = '';
    for (var i = 0; i < n; i++) w += qzPick(['a', 'b']);
    return w;
  }
  function auNum(ans) { return function (v) { var m = String(v).match(/-?\d+/g); return { ok: !!m && m.length === 1 && Number(m[0]) === ans }; }; }
  function auPick(c) { return function (v) { return { ok: qzNorm(v) === qzNorm(c) }; }; }

  /* does it match? */
  QZ_GEN.push({ topic: 'regex', make: function () {
    var r = auGoodRegex(), w = auRandWord(6), ok = DERIV.match(r, w).accepted;
    var ans = ok ? 'matches' : 'does not match';
    return { topic: 'Reading expressions', kind: 'choice', choices: ['matches', 'does not match'], answer: ans, check: auPick(ans),
      prompt: 'Does the word <code>' + auShowWord(w) + '</code> match <code>' + esc(REGEX.show(r)) + '</code>?',
      explain: 'Taking derivatives symbol by symbol leaves <code>' + esc(REGEX.show(DERIV.match(r, w).steps.slice(-1)[0].r)) + '</code>, which ' +
        (ok ? 'accepts ε — so the word matches.' : 'does not accept ε — so it does not match.') };
  } });

  /* Thompson state count */
  QZ_GEN.push({ topic: 'nfa', make: function () {
    var r = auGoodRegex(), n = NFA.thompson(r).n;
    return { topic: "Thompson's construction", prompt: 'How many states does Thompson\'s construction produce for <code>' + esc(REGEX.show(r)) +
      '</code>? (Each symbol gives 2 states; concatenation joins fragments with an ε-edge without merging; |, * and ? each add 2 new states.)',
      answer: String(n), check: auNum(n), placeholder: 'a whole number',
      explain: 'Count bottom-up: ' + REGEX.alphabet(r).length + ' distinct symbols but ' + (REGEX.show(r).match(/[ab]/g) || []).length +
        ' symbol occurrences, each worth 2, plus 2 for every |, * and ?. Total ' + n + '.' };
  } });

  /* DFA states from the subset construction */
  QZ_GEN.push({ topic: 'dfa', make: function () {
    var r = auGoodRegex(), d = DFA.subset(NFA.thompson(r), ['a', 'b']), m = DFA.minimize(d);
    return { topic: 'Minimal DFAs', prompt: 'How many states does the <strong>minimal</strong> complete DFA for <code>' + esc(REGEX.show(r)) +
      '</code> over the alphabet {a, b} have? Count a dead state if it needs one.',
      answer: String(m.n), check: auNum(m.n), placeholder: 'a whole number',
      explain: 'The subset construction gives ' + d.n + ' states; merging states that no word can tell apart leaves ' + m.n + '. ' +
        'The shortest accepted words are ' + DFA.enumerate(m, 4, 8).map(function (w) { return auShowWord(w); }).join(', ') + '.' };
  } });

  /* run a small DFA by hand */
  QZ_GEN.push({ topic: 'dfa', make: function () {
    var n = qzInt(3, 4), delta = [], acc = [];
    for (var q = 0; q < n; q++) { delta.push({ a: qzInt(0, n - 1), b: qzInt(0, n - 1) }); acc.push(Math.random() < 0.4); }
    var d = { n: n, start: 0, alpha: ['a', 'b'], delta: delta, accept: acc };
    var w = auRandWord(6);
    if (w.length < 3) w += 'ab';
    var r = DFA.run(d, w), end = 'q' + r.path[r.path.length - 1];
    var table = '<table class="trace-table"><tr><th>state</th><th>a</th><th>b</th></tr>' + delta.map(function (row, i) {
      return '<tr><td>' + (i === 0 ? '→ ' : '') + 'q' + i + (acc[i] ? ' *' : '') + '</td><td>q' + row.a + '</td><td>q' + row.b + '</td></tr>';
    }).join('') + '</table>';
    return { topic: 'Running a DFA', prompt: 'This DFA starts in q0 (accepting states are starred). Which state is it in after reading <code>' + w + '</code>?' + table,
      answer: end, check: function (v) { return { ok: qzNorm(v).replace(/^q?/, 'q') === end }; }, placeholder: 'e.g. q2',
      explain: 'Follow one row per symbol: ' + r.path.map(function (q) { return 'q' + q; }).join(' → ') + '. The word is ' + (r.accepted ? 'accepted.' : 'rejected.') };
  } });

  /* derivative */
  QZ_GEN.push({ topic: 'deriv', make: function () {
    var r = auGoodRegex(), c = qzPick(['a', 'b']), other = c === 'a' ? 'b' : 'a';
    var right = REGEX.show(DERIV.d(DERIV.simplify(r), c));
    var pool = [REGEX.show(DERIV.d(DERIV.simplify(r), other)), REGEX.show(DERIV.simplify(r)), '∅', 'ε',
      REGEX.show(DERIV.d(DERIV.d(DERIV.simplify(r), c), c))];
    var choices = [right];
    pool.forEach(function (p) { if (choices.indexOf(p) < 0 && choices.length < 4) choices.push(p); });
    if (choices.length < 2) throw new Error('not enough distinct choices');
    return { topic: 'Derivatives', kind: 'choice', choices: choices, answer: right, check: auPick(right),
      prompt: 'Which expression is the (simplified) derivative of <code>' + esc(REGEX.show(r)) + '</code> by <strong>' + c + '</strong> — what remains to be matched after reading one ' + c + '?',
      explain: 'Apply the rules: a symbol becomes ε if it matches and ∅ if not; ∂(r|s) = ∂r | ∂s; ∂(rs) = ∂r·s, plus ∂s when r accepts ε; ∂(r*) = ∂r·r*. Simplified, that gives <code>' + esc(right) + '</code>.' };
  } });

  /* nullable */
  QZ_GEN.push({ topic: 'deriv', make: function () {
    var r = auGoodRegex(), n = DERIV.nullable(r), ans = n ? 'yes' : 'no';
    return { topic: 'Nullability', kind: 'choice', choices: ['yes', 'no'], answer: ans, check: auPick(ans),
      prompt: 'Does <code>' + esc(REGEX.show(r)) + '</code> match the empty word ε?',
      explain: 'ε matches r* and r? always, a symbol never, r|s if either side does, and rs only if both do. So the answer is ' + ans + '.' };
  } });

  /* shortest accepted word */
  QZ_GEN.push({ topic: 'regex', make: function () {
    var r = auGoodRegex(), m = DFA.minimize(DFA.subset(NFA.thompson(r), ['a', 'b'])), first = DFA.enumerate(m, 1, 10)[0];
    if (first === undefined) throw new Error('empty language');
    return { topic: 'Shortest match', prompt: 'What is the shortest word matched by <code>' + esc(REGEX.show(r)) + '</code>? If several tie, give the alphabetically first. Type ε for the empty word.',
      answer: auShowWord(first), placeholder: 'a word, or ε',
      check: function (v) { var w = String(v).trim().replace(/\s+/g, ''); if (/^(ε|eps|epsilon)?$/i.test(w)) w = ''; return { ok: w === first }; },
      explain: 'In shortlex order the matches begin ' + DFA.enumerate(m, 5, 10).map(auShowWord).join(', ') + '.' };
  } });
