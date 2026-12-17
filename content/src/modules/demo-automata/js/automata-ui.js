  /* ============================================================
     AUTOMATA — tool runners. Engines: regex.js, nfa.js, dfa.js,
     deriv.js; drawing: fa-draw.js.
     ============================================================ */
  function auWord(raw) {
    var w = String(raw).replace(/\s+/g, '');
    if (w === 'ε') return '';
    if (!/^[a-z0-9]*$/.test(w)) throw new Error('A word may contain only letters and digits (or ε for the empty word).');
    if (w.length > 24) throw new Error('Keep words to 24 symbols or fewer.');
    return w;
  }
  function auShowWord(w) { return w === '' ? 'ε' : w; }
  function auSet(s) { return '{' + s.map(function (q) { return 'q' + q; }).join(', ') + '}'; }

  /* A preset <select> writes its expression into the tool's main field. */
  function auPreset(sel, field) {
    if (!sel.value) return;
    var parts = sel.value.split('§');
    document.getElementById(field).value = parts[0];
    var tool = sel.closest('.tool'), w = tool ? tool.querySelector('[data-word]') : null;
    if (w && parts[1] !== undefined) w.value = parts[1];
    var fn = toolFn(tool.getAttribute('data-run'));
    if (fn) fn();
  }

  function auTape(word, pos) {
    if (!word.length) return '<div class="vz-tape"><div class="vz-cell here">ε</div></div>';
    return '<div class="vz-tape">' + word.split('').map(function (c, i) {
      return '<div class="vz-cell' + (i < pos ? ' read' : i === pos ? ' here' : '') + '">' + esc(c) + '</div>';
    }).join('') + '</div>';
  }

  /* ---------- Thompson's construction + NFA simulation ---------- */
  function thompsonTool() {
    var out = document.getElementById('th-output'), ast, word;
    try { ast = REGEX.parse(kitVal('th-re')); word = auWord(kitVal('th-word')); }
    catch (e) { out.innerHTML = kitErr(e.message); return; }
    var nfa = NFA.thompson(ast), sim = NFA.simulate(nfa, word), total = sim.trace.length;
    var eps = nfa.edges.filter(function (e) { return e.c === null; }).length;
    var draw = FA_DRAW.fromNFA(nfa);
    kitPlayer('thompsonTool', out, total, function (f) {
      var t = sim.trace[f], on = {}, onE = {};
      t.set.forEach(function (q) { on[q] = 1; });
      t.used.forEach(function (e) { onE[e.from + '>' + e.to] = 1; });
      var acc = t.set.indexOf(nfa.accept) >= 0;
      var note = f === 0 ? 'Before reading anything the machine is in the ε-closure of q0: ' + auSet(t.set) + '.'
        : 'Read "' + word[f - 1] + '": follow every ' + word[f - 1] + '-edge out of the active set, then take the ε-closure. Active: ' + (t.set.length ? auSet(t.set) : '∅ — every path has died') + '.';
      return '<div class="ix-canvas">' + FA_DRAW.svg(draw, { on: on, onEdges: onE, small: nfa.n > 14 }) + '</div>' +
        auTape(word, f) + '<div class="vz-note">' + esc(note) + (acc ? ' The accepting state q' + nfa.accept + ' is active.' : '') + '</div>';
    }, {
      sig: REGEX.show(ast) + '|' + word,
      label: function (f) { return 'symbols read <strong>' + f + '</strong> of ' + word.length; },
      after: '<div class="vz-stats"><div class="vz-stat"><b>' + nfa.n + '</b><span>states</span></div>' +
        '<div class="vz-stat"><b>' + (nfa.edges.length - eps) + '</b><span>symbol edges</span></div>' +
        '<div class="vz-stat"><b>' + eps + '</b><span>ε-edges</span></div>' +
        '<div class="vz-stat ' + (sim.accepted ? 'good' : 'bad') + '"><b>' + (sim.accepted ? 'accept' : 'reject') + '</b><span>"' + esc(auShowWord(word)) + '"</span></div></div>' +
        '<p class="tool-note">Parsed as <code>' + esc(REGEX.show(ast)) + '</code>. Highlighted states are <em>all</em> the states the machine could be in at once — that set is exactly what the subset construction in topic 2 turns into a single DFA state.</p>'
    });
  }

  /* ---------- subset construction, step by step ---------- */
  function subsetTool() {
    var out = document.getElementById('ss-output'), ast;
    try { ast = REGEX.parse(kitVal('ss-re')); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var nfa = NFA.thompson(ast), alpha = REGEX.alphabet(ast);
    if (!alpha.length) { out.innerHTML = '<div class="vz-note">This expression uses no symbols, so its DFA has a single state and nothing to construct. Try one with letters.</div>'; return; }
    var d = DFA.subset(nfa, alpha), steps = d.steps, total = steps.length + 1;
    kitPlayer('subsetTool', out, total, function (f) {
      /* states and edges discovered after f steps */
      var known = 1, edges = [], last = f ? steps[f - 1] : null;
      for (var i = 0; i < f; i++) {
        known = Math.max(known, steps[i].to + 1, steps[i].from + 1);
        edges.push({ from: steps[i].from, to: steps[i].to, label: steps[i].c, eps: false });
      }
      var m = { n: known, start: 0, accept: function (q) { return d.accept[q]; }, edges: edges, name: function (q) { return 'D' + q; } };
      var on = {}, onE = {};
      if (last) { on[last.to] = 1; onE[last.from + '>' + last.to] = 1; } else on[0] = 1;
      var rows = '<tr><th>step</th><th>from</th><th>symbol</th><th class="l">move</th><th class="l">ε-closure</th><th>to</th></tr>' +
        steps.map(function (s, i) {
          var cls = i + 1 > f ? ' class="ix-future"' : i + 1 === f ? ' class="ix-now"' : '';
          return '<tr' + cls + '><td>' + (i + 1) + '</td><td>D' + s.from + '</td><td>' + s.c + '</td><td class="l">' + (s.move.length ? auSet(s.move) : '∅') +
            '</td><td class="l">' + (s.set.length ? auSet(s.set) : '∅') + '</td><td>D' + s.to + (s.fresh ? ' <span class="vz-ok">new</span>' : '') + '</td></tr>';
        }).join('');
      var note = !last ? 'Start: D0 is the ε-closure of the NFA start state, ' + auSet(d.sets[0]) + '.'
        : 'From D' + last.from + ' on "' + last.c + '": the NFA can move to ' + (last.move.length ? auSet(last.move) : 'nothing') + ', whose closure is ' +
          (last.set.length ? auSet(last.set) : '∅') + (last.fresh ? ' — a set not seen before, so it becomes the new state D' + last.to + '.' : ' — that is D' + last.to + ', already known.');
      return '<div class="ix-canvas">' + FA_DRAW.svg(m, { on: on, onEdges: onE }) + '</div><div class="vz-note">' + esc(note) + '</div>' +
        '<table class="trace-table">' + rows + '</table>';
    }, {
      sig: REGEX.show(ast),
      label: function (f) { return 'step <strong>' + f + '</strong> of ' + steps.length; },
      after: '<div class="vz-stats"><div class="vz-stat"><b>' + nfa.n + '</b><span>NFA states</span></div>' +
        '<div class="vz-stat"><b>' + d.n + '</b><span>DFA states</span></div>' +
        '<div class="vz-stat"><b>' + Math.pow(2, nfa.n).toLocaleString('en-GB') + '</b><span>possible subsets</span></div></div>' +
        '<table class="trace-table"><tr><th>DFA state</th><th class="l">NFA states it stands for</th><th>accepting?</th></tr>' +
        d.sets.map(function (s, i) { return '<tr><td>D' + i + '</td><td class="l">' + (s.length ? auSet(s) : '∅ (dead)') + '</td><td>' + (d.accept[i] ? '<span class="vz-ok">yes</span>' : 'no') + '</td></tr>'; }).join('') +
        '</table>'
    });
  }

  /* ---------- minimal DFA, run on a word ---------- */
  function dfaRunTool() {
    var out = document.getElementById('dr-output'), ast, word;
    try { ast = REGEX.parse(kitVal('dr-re')); word = auWord(kitVal('dr-word')); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var alpha = REGEX.alphabet(ast);
    word.split('').forEach(function (c) { if (alpha.indexOf(c) < 0) alpha.push(c); });
    alpha.sort();
    var full = DFA.subset(NFA.thompson(ast), alpha), min = DFA.minimize(full);
    var useMin = kitOn('dr-min'), d = useMin ? min : full;
    var dead = DFA.deadStates(d), deadMap = {};
    dead.forEach(function (x, q) { if (x) deadMap[q] = 1; });
    var r = DFA.run(d, word), total = r.path.length;
    var draw = FA_DRAW.fromDFA(d, undefined, useMin ? 'M' : 'D');
    var words = DFA.enumerate(min, 12, 12);
    kitPlayer('dfaRunTool', out, total, function (f) {
      var q = r.path[f], on = {}, onE = {};
      on[q] = 1;
      if (f) onE[r.path[f - 1] + '>' + q] = 1;
      var nm = (useMin ? 'M' : 'D') + q;
      var note = f === 0 ? 'Start in ' + nm + '.' : 'Read "' + word[f - 1] + '": ' + (useMin ? 'M' : 'D') + r.path[f - 1] + ' → ' + nm + '.' + (deadMap[q] ? ' This is a dead state: no accepting state can be reached from here, whatever comes next.' : '');
      if (f === total - 1) note += ' Input finished in ' + nm + ', which is ' + (d.accept[q] ? 'accepting — accept.' : 'not accepting — reject.');
      return '<div class="ix-canvas">' + FA_DRAW.svg(draw, { on: on, onEdges: onE, dead: deadMap, small: d.n > 9 }) + '</div>' +
        auTape(word, f) + '<div class="vz-note">' + esc(note) + '</div>';
    }, {
      sig: REGEX.show(ast) + '|' + word + '|' + useMin,
      label: function (f) { return 'symbols read <strong>' + f + '</strong> of ' + word.length; },
      after: '<div class="vz-stats"><div class="vz-stat"><b>' + full.n + '</b><span>after subset construction</span></div>' +
        '<div class="vz-stat good"><b>' + min.n + '</b><span>minimal DFA</span></div>' +
        '<div class="vz-stat"><b>' + min.rounds + '</b><span>refinement rounds</span></div>' +
        '<div class="vz-stat ' + (r.accepted ? 'good' : 'bad') + '"><b>' + (r.accepted ? 'accept' : 'reject') + '</b><span>"' + esc(auShowWord(word)) + '"</span></div></div>' +
        '<p class="tool-note"><strong>First accepted words</strong> (shortest first, then alphabetical): ' +
        (words.length ? words.map(function (w) { return '<code>' + esc(auShowWord(w)) + '</code>'; }).join(' ') : 'none — this expression denotes the empty language') + '</p>' +
        (useMin ? '<p class="tool-note">Merged groups: ' + min.groups.map(function (g, i) { return 'M' + i + ' = {' + g.map(function (x) { return 'D' + x; }).join(', ') + '}'; }).join(' · ') + '</p>' : '')
    });
  }

  /* ---------- are two expressions equivalent? ---------- */
  function equivTool() {
    var out = document.getElementById('eq-output'), a, b;
    try { a = REGEX.parse(kitVal('eq-a')); } catch (e) { out.innerHTML = kitErr('First expression: ' + e.message); return; }
    try { b = REGEX.parse(kitVal('eq-b')); } catch (e) { out.innerHTML = kitErr('Second expression: ' + e.message); return; }
    var alpha = REGEX.alphabet(a).concat(REGEX.alphabet(b)).filter(function (c, i, arr) { return arr.indexOf(c) === i; }).sort();
    var da = DFA.minimize(DFA.subset(NFA.thompson(a), alpha)), db = DFA.minimize(DFA.subset(NFA.thompson(b), alpha));
    var diff = DFA.distinguish(da, db);
    var pane = function (d, title, p) {
      var dead = {}; DFA.deadStates(d).forEach(function (x, q) { if (x) dead[q] = 1; });
      return '<div><div class="vz-mono">' + title + ' · ' + d.n + ' states</div><div class="ix-canvas">' + FA_DRAW.svg(FA_DRAW.fromDFA(d, undefined, p), { dead: dead, small: true }) + '</div></div>';
    };
    out.innerHTML = '<div class="vz-two">' + pane(da, esc(REGEX.show(a)), 'A') + pane(db, esc(REGEX.show(b)), 'B') + '</div>' +
      (diff === null
        ? '<div class="verdict safe">Equivalent. Both minimal DFAs have ' + da.n + ' states, and walking them in lock-step never reaches a pair that disagrees — so they accept exactly the same words.</div>'
        : '<div class="verdict bad">Not equivalent. The shortest word they disagree on is <strong>' + esc(auShowWord(diff.word)) + '</strong>: the ' +
          (diff.first ? 'first' : 'second') + ' expression accepts it and the ' + (diff.first ? 'second' : 'first') + ' does not.</div>');
  }

  /* ---------- Brzozowski derivatives ---------- */
  function derivTool() {
    var out = document.getElementById('dv-output'), ast, word;
    try { ast = REGEX.parse(kitVal('dv-re')); word = auWord(kitVal('dv-word')); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var m = DERIV.match(ast, word), total = m.steps.length;
    kitPlayer('derivTool', out, total, function (f) {
      var rows = '<tr><th>after</th><th class="l">what is left to match</th><th>accepts ε?</th></tr>' + m.steps.map(function (s, i) {
        var cls = i > f ? ' class="ix-future"' : i === f ? ' class="ix-now"' : '';
        return '<tr' + cls + '><td class="vz-mono">' + (i === 0 ? '—' : esc(auShowWord(word.slice(0, i)))) + '</td><td class="l vz-mono">' + esc(REGEX.show(s.r)) +
          '</td><td>' + (s.nullable ? '<span class="vz-ok">yes</span>' : '<span class="vz-no">no</span>') + '</td></tr>';
      }).join('');
      var s = m.steps[f];
      var note = f === 0 ? 'Start with the expression itself, ' + REGEX.show(s.r) + '.'
        : 'Take the derivative by "' + s.c + '": ' + REGEX.show(m.steps[f - 1].r) + ' → ' + REGEX.show(s.r) + '.' + (s.r.t === 'empty' ? ' ∅ means no continuation can ever match: the word is rejected whatever follows.' : '');
      if (f === total - 1) note += ' The whole word is read; the result ' + (s.nullable ? 'accepts ε, so the word matches.' : 'does not accept ε, so the word does not match.');
      return auTape(word, f) + '<div class="vz-note">' + esc(note) + '</div><table class="trace-table">' + rows + '</table>';
    }, {
      sig: REGEX.show(ast) + '|' + word,
      label: function (f) { return 'symbols read <strong>' + f + '</strong> of ' + word.length; },
      after: '<div class="verdict ' + (m.accepted ? 'safe' : 'bad') + '">"' + esc(auShowWord(word)) + '" ' + (m.accepted ? 'matches' : 'does not match') + ' ' + esc(REGEX.show(ast)) + '.</div>'
    });
  }
