  /* ============================================================
     KIT — the small amount of glue the demo tools share.

     kitPlayer   a frame player for tools that precompute every step of an
                 algorithm and then let the reader scrub through them. The
                 transport bar is IX.player's, so it looks like every other
                 stepper; the frame is painted into its own box so dragging
                 the scrubber never replaces the slider under the pointer.
     kitRange    range sliders are not wired by the live-input layer (it
                 listens to text and number fields), so a slider calls this:
                 it updates the slider's printed value and re-runs the tool
                 it lives in.
     kitRng      a seeded generator, so "random" inputs are reproducible.
     ============================================================ */
  var KIT = { frames: {}, totals: {}, paint: {}, sigs: {}, labels: {} };

  /**
   * id      player id; also the prefix of the generated <id>Step handler,
   *         so it must not collide with any function the page declares.
   * out     the tool's output element; gets a bar box and a frame box.
   * total   number of frames.
   * paint   paint(frameIndex) → HTML for the frame box.
   * opts    { sig, start: 'first'|'last', label(f) → html, after: html }
   */
  function kitPlayer(id, out, total, paint, opts) {
    opts = opts || {};
    total = Math.max(1, total);
    var sig = opts.sig === undefined ? null : String(opts.sig);
    var f = KIT.frames[id];
    if (f === undefined || sig !== KIT.sigs[id] || f > total - 1) {
      f = opts.start === 'last' ? total - 1 : 0;
    }
    KIT.frames[id] = f; KIT.totals[id] = total; KIT.paint[id] = paint; KIT.sigs[id] = sig;
    KIT.labels[id] = opts.label || function (k) { return 'step <strong>' + (k + 1) + '</strong> of ' + total; };
    if (typeof window[id + 'Step'] !== 'function') {
      window[id + 'Step'] = function (d, s) { kitStep(id, d, s); };
    }
    out.innerHTML = '<div id="' + id + '-bar"></div><div id="' + id + '-frame"></div>' + (opts.after || '');
    kitPaint(id, true);
  }

  function kitPaint(id, withBar) {
    var f = KIT.frames[id], total = KIT.totals[id];
    var fr = document.getElementById(id + '-frame');
    if (fr) fr.innerHTML = KIT.paint[id](f);
    var bar = document.getElementById(id + '-bar');
    if (!bar) return;
    if (withBar) {
      bar.innerHTML = IX.player(id, f, total, '<span id="' + id + '-lab">' + KIT.labels[id](f) + '</span>', null);
    } else {
      var lab = document.getElementById(id + '-lab');
      if (lab) lab.innerHTML = KIT.labels[id](f);
    }
  }

  function kitStep(id, d, fromSlider) {
    var total = KIT.totals[id];
    if (total === undefined) return;
    if (d === 'play') {
      if (!IX.playing[id] && KIT.frames[id] >= total - 1) KIT.frames[id] = 0;
      IX.play(id, total,
        function () { return KIT.frames[id]; },
        function (f) { KIT.frames[id] = f; kitPaint(id, true); }, 520);
      kitPaint(id, true);
      return;
    }
    IX.stop(id);
    if (d === 'first') KIT.frames[id] = 0;
    else if (d === 'last') KIT.frames[id] = total - 1;
    else if (typeof d === 'number' && fromSlider) KIT.frames[id] = Math.max(0, Math.min(total - 1, d));
    else KIT.frames[id] = Math.max(0, Math.min(total - 1, KIT.frames[id] + d));
    kitPaint(id, !fromSlider);
  }

  /* A slider's printed value lives in an element whose id is the slider's
     id plus "-v". */
  function kitRange(el) {
    var v = document.getElementById(el.id + '-v');
    if (v) v.textContent = el.value;
    var tool = el.closest ? el.closest('.tool') : null;
    if (!tool) return;
    var name = tool.getAttribute('data-run');
    var fn = name ? toolFn(name) : null;
    if (!fn) return;
    try { IX.stop(name); fn(); } catch (e) { /* half-dragged input is allowed to be odd */ }
  }

  /* Keep every slider's printed value honest after a reset. */
  function kitSyncRanges() {
    var rs = document.querySelectorAll('.tool input[type="range"]');
    for (var i = 0; i < rs.length; i++) {
      var v = document.getElementById(rs[i].id + '-v');
      if (v) v.textContent = rs[i].value;
    }
  }

  function kitRng(seed) {
    var s = (Number(seed) >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function kitVal(id) { var e = document.getElementById(id); return e ? e.value : ''; }
  function kitNum(id, lo, hi, dflt) {
    var n = Number(kitVal(id));
    if (!Number.isFinite(n)) n = dflt;
    return Math.max(lo, Math.min(hi, Math.round(n)));
  }
  function kitOn(id) { var e = document.getElementById(id); return !!(e && e.checked); }
  function kitErr(msg) { return '<div class="tool-error">' + esc(msg) + '</div>'; }

  /* Wrap a reset so sliders re-print their values. */
  (function () {
    var base = toolReset;
    toolReset = function (btn) { base(btn); kitSyncRanges(); var t = btn.closest('.tool'); if (t) { var n = t.getAttribute('data-run'); if (n) { delete KIT.frames[n]; var fn = toolFn(n); if (fn) fn(); } } };
  })();
