/* StudyKit app bridge — injected into every module page by scripts/sync-modules.mjs.
 *
 * Speaks the postMessage protocol in ARCHITECTURE.md:
 *   module → app  { source:'studykit', type: ready | section | quiz | tool | exam:made | exam:checked, ... }
 *   app → module  { source:'studykit-app', type: goto | theme | exam:make | exam:check, ... }
 *
 * Plain ES2017, no imports. Never throws; does nothing when the page is not framed.
 * The module's own globals (QZ_GEN, qzCur, qzAnswered, NAV, showSection, ...) are
 * reached by name — they are top-level declarations of the module's classic script.
 */
(function () {
  'use strict';
  try {
    if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
  } catch (e) { return; }
  if (window.__studykitBridge) return;          // injected twice: keep the first

  var TOOL_DEBOUNCE_MS = 600;     // after the module's own 300 ms live re-run
  var TOOL_MIN_GAP_MS = 2000;     // at most one tool message per tool per 2 s
  var EXAM_KEEP = 1000;           // kept questions, oldest evicted first

  var MODULE = (function () {
    try {
      var p = String(window.location.pathname || '');
      var m = /([^\/]+?)\.html?$/i.exec(p);
      if (m) return decodeURIComponent(m[1]);
    } catch (e) {}
    try { return document.title || 'unknown'; } catch (e) { return 'unknown'; }
  })();

  /* ---------------------------------------------------------- utils */
  function post(msg) {
    try {
      msg.source = 'studykit';
      if (msg.module === undefined) msg.module = MODULE;
      window.parent.postMessage(msg, '*');
    } catch (e) {
      // A non-cloneable field slipped in: retry with a JSON round trip.
      try { window.parent.postMessage(JSON.parse(JSON.stringify(msg)), '*'); } catch (e2) {}
    }
  }
  function str(v) { try { return v === undefined || v === null ? '' : String(v); } catch (e) { return ''; } }
  var evalOk = true;
  function g(name) {
    // Global lexical bindings (const/let) are not on window; reach them by name.
    try {
      if (name in window) return window[name];
    } catch (e) {}
    if (!evalOk) return undefined;
    try { return (0, eval)('typeof ' + name + ' !== "undefined" ? ' + name + ' : undefined'); }
    catch (e) { evalOk = false; return undefined; }     // e.g. a CSP without 'unsafe-eval'
  }
  function gens() { var q = g('QZ_GEN'); return Array.isArray(q) ? q : []; }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function stripTags(s) { return str(s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }

  /* ---------------------------------------------------------- tag generators with their key */
  var lastMade = null, inExam = false;
  function tagGenerators() {
    var list = gens();
    for (var i = 0; i < list.length; i++) {
      (function (gen) {
        try {
          if (!gen || typeof gen.make !== 'function' || gen.make.__skTagged) return;
          var orig = gen.make;
          var wrapped = function () {
            var q = orig.apply(this, arguments);
            try {
              if (q && typeof q === 'object') {
                q.__key = gen.topic;
                if (!inExam) lastMade = q;      // fallback for finding qzCur without eval
              }
            } catch (e) {}
            return q;
          };
          wrapped.__skTagged = true;
          gen.make = wrapped;
        } catch (e) {}
      })(list[i]);
    }
  }

  /* ---------------------------------------------------------- practice quiz reporting */
  function reportQuiz(q, given, ok) {
    try {
      post({
        type: 'quiz',
        topicKey: str(q.__key) || stripTags(q.topic),
        label: stripTags(q.topic),
        prompt: str(q.prompt),
        given: str(given),
        ok: !!ok,
        answer: str(q.answer),
        explain: str(q.explain)
      });
    } catch (e) {}
  }

  function curQuestion() {
    var q = g('qzCur');
    if (q && typeof q === 'object') return q;
    return evalOk ? null : lastMade;
  }

  // The original functions run unchanged; a report goes out when the current
  // question goes from unanswered (no .result) to answered by this call.
  function wrapQuizFn(name, givenOf) {
    try {
      var orig = window[name];
      if (typeof orig !== 'function' || orig.__skWrapped) return;
      var wrapped = function () {
        var before = curQuestion();
        var had = !!(before && before.result);
        var r = orig.apply(this, arguments);
        try {
          var q = curQuestion();
          if (q && q === before && !had && q.result) {
            var res = q.result;
            reportQuiz(q, givenOf(q, arguments), !!res.ok && !res.revealed);
          }
        } catch (e) {}
        return r;
      };
      wrapped.__skWrapped = true;
      window[name] = wrapped;
    } catch (e) {}
  }
  function wrapQuiz() {
    wrapQuizFn('qzSubmit', function (q, args) { return q.given !== undefined ? q.given : args[0]; });
    wrapQuizFn('qzReveal', function () { return ''; });
  }

  /* ---------------------------------------------------------- sections */
  function hookNav() {
    try {
      var nav = g('NAV');
      if (nav && Array.isArray(nav.onShow)) {
        nav.onShow.push(function (id) { post({ type: 'section', section: str(id) }); });
      }
    } catch (e) {}
  }
  function currentSection() {
    try { var nav = g('NAV'); if (nav && nav.current) return str(nav.current); } catch (e) {}
    try { var a = document.querySelector('.topic-section.active'); if (a) return a.id; } catch (e) {}
    return null;
  }

  /* ---------------------------------------------------------- tools */
  var toolTimers = {}, toolLast = {};
  function toolEvent(ev) {
    try {
      var t = ev && ev.target;
      if (!t || !t.closest) return;
      var tool = t.closest('.tool[data-run]');
      if (!tool) return;
      var name = tool.getAttribute('data-run');
      if (!name || name === 'qzNext') return;      // the self-test reports via 'quiz'
      if (toolTimers[name]) clearTimeout(toolTimers[name]);
      var fire = function () {
        toolTimers[name] = null;
        var now = Date.now(), last = toolLast[name] || 0;
        if (now - last < TOOL_MIN_GAP_MS) {
          toolTimers[name] = setTimeout(fire, TOOL_MIN_GAP_MS - (now - last));
          return;
        }
        toolLast[name] = now;
        post({ type: 'tool', tool: name });
      };
      toolTimers[name] = setTimeout(fire, TOOL_DEBOUNCE_MS);
    } catch (e) {}
  }

  /* ---------------------------------------------------------- app → module */
  function doGoto(section, anchor) {
    try {
      if (section && document.getElementById(section)) {
        var show = g('showSection');
        if (typeof show === 'function') show(section);
      }
    } catch (e) {}
    if (anchor) {
      var scroll = function () {
        try {
          var el = document.getElementById(anchor);
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e) {}
      };
      // showSection scrolls to the top (smoothly); land on the anchor after it.
      try { setTimeout(scroll, 60); } catch (e) { scroll(); }
    }
  }

  function doTheme(theme) {
    try {
      if (theme !== 'dark' && theme !== 'light') return;
      document.documentElement.setAttribute('data-theme', theme);
      try { localStorage.setItem(g('THEME_KEY') || 'studykit-theme', theme); } catch (e) {}
      var lab = g('applyThemeLabel');
      if (typeof lab === 'function') lab();
    } catch (e) {}
  }

  /* exam: questions kept here, with their check functions, until marked */
  var kept = new Map(), seq = 0;
  function keep(id, rec) {
    kept.set(id, rec);
    while (kept.size > EXAM_KEEP) kept.delete(kept.keys().next().value);
  }

  function makeOne(gen) {
    for (var tries = 0; tries < 12; tries++) {
      try {
        var q = gen.make();
        if (q && typeof q === 'object' && (q.prompt !== undefined)) return q;
      } catch (e) {}
    }
    return null;
  }

  function examMake(topics, n) {
    tagGenerators();
    inExam = true;
    try { return examMakeInner(topics, n); } finally { inExam = false; }
  }
  function examMakeInner(topics, n) {
    var all = gens(), pool = [];
    var want = topics === 'all' || !Array.isArray(topics) ? null : topics.map(str);
    for (var i = 0; i < all.length; i++) {
      var gg = all[i];
      if (!gg || typeof gg.make !== 'function') continue;
      if (want && want.indexOf(str(gg.topic)) < 0) continue;
      pool.push(gg);
    }
    n = Math.max(0, Math.min(200, Math.floor(Number(n) || 0)));
    var items = [];
    if (!pool.length || !n) return items;

    // Walk shuffled passes over the pool so the paper spreads across generators.
    var order = [], seen = {}, attempts = 0;
    while (items.length < n && attempts < n * 6 + 20) {
      attempts++;
      if (!order.length) order = shuffle(pool.slice());
      var gen = order.pop();
      var q = makeOne(gen);
      if (!q) continue;
      var p = str(q.prompt);
      if (seen[p] && attempts < n * 4) continue;      // avoid repeats while we can
      seen[p] = true;
      var kind = q.kind === 'choice' && Array.isArray(q.choices) ? 'choice' : 'text';
      var choices = kind === 'choice' ? shuffle(q.choices.slice()).map(str) : undefined;
      var id = MODULE + ':' + Date.now().toString(36) + ':' + (++seq).toString(36);
      keep(id, { q: q, key: str(gen.topic), choices: choices });
      var item = {
        id: id, module: MODULE, topicKey: str(gen.topic), label: stripTags(q.topic) || str(gen.topic),
        prompt: p, kind: kind
      };
      if (choices) item.choices = choices;
      if (q.placeholder) item.placeholder = str(q.placeholder);
      items.push(item);
    }
    return items;
  }

  function examCheck(answers) {
    var out = [];
    if (!Array.isArray(answers)) return out;
    for (var i = 0; i < answers.length; i++) {
      var a = answers[i] || {}, id = str(a.id), given = str(a.given);
      var rec = kept.get(id);
      if (!rec) { out.push({ id: id, ok: false, answer: '', explain: '', given: given }); continue; }
      var ok = false;
      if (given.trim()) {
        try { var res = rec.q.check(given); ok = !!(res && res.ok); } catch (e) { ok = false; }
      }
      out.push({ id: id, ok: ok, answer: str(rec.q.answer), explain: str(rec.q.explain), given: given });
    }
    return out;
  }

  function onMessage(ev) {
    try {
      if (ev.source && ev.source !== window.parent) return;
      var d = ev.data;
      if (!d || typeof d !== 'object' || d.source !== 'studykit-app') return;
      switch (d.type) {
        case 'goto': doGoto(str(d.section), d.anchor ? str(d.anchor) : null); break;
        case 'theme': doTheme(d.theme); break;
        case 'exam:make': {
          var items = [];
          try { items = examMake(d.topics, d.n); } catch (e) { items = []; }
          post({ type: 'exam:made', reqId: d.reqId, items: items });
          break;
        }
        case 'exam:check': {
          var results = [];
          try { results = examCheck(d.answers); } catch (e) { results = []; }
          post({ type: 'exam:checked', reqId: d.reqId, results: results });
          break;
        }
        default: break;
      }
    } catch (e) {}
  }

  /* ---------------------------------------------------------- debug handle (read-only) */
  try {
    var debug = {
      version: 1,
      module: MODULE,
      size: function () { return kept.size; },
      ids: function () { return Array.from(kept.keys()); },
      peek: function (id) {
        var r = kept.get(str(id));
        return r ? Object.freeze({ topicKey: r.key, answer: str(r.q.answer), kind: r.choices ? 'choice' : 'text' }) : null;
      }
    };
    Object.defineProperty(window, '__studykitBridge', { value: Object.freeze(debug), writable: false, configurable: false });
  } catch (e) {}

  /* ---------------------------------------------------------- boot */
  var booted = false;
  function start() {
    if (booted) return;
    booted = true;
    try { tagGenerators(); } catch (e) {}
    try { wrapQuiz(); } catch (e) {}
    try { hookNav(); } catch (e) {}
    try {
      document.addEventListener('input', toolEvent, true);
      document.addEventListener('change', toolEvent, true);
    } catch (e) {}
    try {
      var title = '';
      try { title = document.title; } catch (e) {}
      post({ type: 'ready', section: currentSection(), title: title });
    } catch (e) {}
  }

  try { window.addEventListener('message', onMessage, false); } catch (e) {}
  try {
    // The module boots on DOMContentLoaded via a listener registered before this
    // script ran, so a listener added now runs after it.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  } catch (e) { try { start(); } catch (e2) {} }
})();
