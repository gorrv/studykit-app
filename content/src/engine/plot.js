  /* ============================================================
     PLOT — a small SVG line/point chart, enough for growth curves and
     experiment results. Linear or log-10 y axis. Everything is styled by
     class (vz-*), so both themes come for free.
     ============================================================ */
  var PLOT = (function () {
    function nice(lo, hi, count) {
      var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / count)));
      var err = span / count / step;
      if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
      var out = [];
      for (var v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
      return out;
    }
    function fmt(v) {
      var a = Math.abs(v);
      if (a >= 1e6) return v.toExponential(0).replace('e+', 'e');
      if (a >= 1e4) return Math.round(v / 1000) + 'k';
      if (a > 0 && a < 0.01) return v.toExponential(0);
      return String(+v.toPrecision(3));
    }

    /**
     * o = { W, H, x:[lo,hi], y:[lo,hi], logY, xlabel, ylabel,
     *       series:[{ pts:[[x,y],…], cls, label, dash }],
     *       marks:[{ x, y, cls, label }], vlines:[{ x, cls, label }] }
     */
    function chart(o) {
      var W = o.W || 640, H = o.H || 300, L = 58, R = 16, T = 14, B = 40;
      var x0 = o.x[0], x1 = o.x[1], y0 = o.y[0], y1 = o.y[1];
      var ly = function (v) { return Math.log10(Math.max(v, 1e-300)); };
      if (o.logY) { y0 = Math.floor(ly(Math.max(y0, 1e-9))); y1 = Math.ceil(ly(y1)); if (y1 <= y0) y1 = y0 + 1; }
      var sx = function (x) { return L + (x - x0) / ((x1 - x0) || 1) * (W - L - R); };
      var sy = function (y) {
        var v = o.logY ? ly(y) : y;
        var p = T + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - T - B);
        return Math.max(T - 6, Math.min(H - B + 6, p));
      };
      var out = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'chart') + '">';
      out += '<defs><clipPath id="' + (o.id || 'pc') + '-clip"><rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></clipPath></defs>';
      /* grid + ticks */
      var yt = o.logY ? (function () { var a = [], st = Math.max(1, Math.ceil((y1 - y0) / 6)); for (var e = y0; e <= y1; e += st) a.push(Math.pow(10, e)); return a; })()
                      : nice(y0, y1, 5);
      yt.forEach(function (v) {
        var y = sy(v);
        out += '<line class="vz-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>';
        out += '<text class="vz-tick" x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + (o.logY ? '10' + sup(Math.round(Math.log10(v))) : fmt(v)) + '</text>';
      });
      nice(x0, x1, 6).forEach(function (v) {
        var x = sx(v);
        out += '<line class="vz-grid" x1="' + x + '" x2="' + x + '" y1="' + T + '" y2="' + (H - B) + '"/>';
        out += '<text class="vz-tick" x="' + x + '" y="' + (H - B + 16) + '" text-anchor="middle">' + fmt(v) + '</text>';
      });
      out += '<line class="vz-axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/>';
      out += '<line class="vz-axis" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      if (o.xlabel) out += '<text class="vz-axlab" x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(o.xlabel) + '</text>';
      if (o.ylabel) out += '<text class="vz-axlab" x="14" y="' + ((T + H - B) / 2) + '" text-anchor="middle" transform="rotate(-90 14 ' + ((T + H - B) / 2) + ')">' + esc(o.ylabel) + '</text>';
      out += '<g clip-path="url(#' + (o.id || 'pc') + '-clip)">';
      (o.vlines || []).forEach(function (v) {
        var x = sx(v.x);
        out += '<line class="vz-vline ' + (v.cls || '') + '" x1="' + x + '" x2="' + x + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      });
      (o.series || []).forEach(function (s) {
        var d = s.pts.filter(function (p) { return Number.isFinite(p[1]) && (!o.logY || p[1] > 0); })
          .map(function (p, i) { return (i ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1); }).join(' ');
        if (d) out += '<path class="vz-line ' + (s.cls || '') + (s.dash ? ' vz-dash' : '') + '" d="' + d + '"/>';
        if (s.dots) s.pts.forEach(function (p) { if (Number.isFinite(p[1])) out += '<circle class="vz-dot ' + (s.cls || '') + '" cx="' + sx(p[0]).toFixed(1) + '" cy="' + sy(p[1]).toFixed(1) + '" r="3"/>'; });
      });
      (o.marks || []).forEach(function (m) {
        out += '<circle class="vz-mark ' + (m.cls || '') + '" cx="' + sx(m.x) + '" cy="' + sy(m.y) + '" r="5"/>';
      });
      out += '</g>';
      (o.vlines || []).forEach(function (v) {
        if (v.label) out += '<text class="vz-vlab" x="' + (sx(v.x) + 5) + '" y="' + (T + 12) + '">' + esc(v.label) + '</text>';
      });
      (o.marks || []).forEach(function (m) {
        if (m.label) out += '<text class="vz-vlab" x="' + (sx(m.x) + 8) + '" y="' + (sy(m.y) - 8) + '">' + esc(m.label) + '</text>';
      });
      return out + '</svg>';
    }

    function sup(n) {
      var map = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
      return String(n).split('').map(function (c) { return map[c] || c; }).join('');
    }

    /* A legend row: [{cls,label}] → HTML. */
    function legend(items) {
      return '<div class="vz-legend">' + items.map(function (it) {
        return '<span class="vz-key"><span class="vz-sw ' + it.cls + '"></span>' + it.label + '</span>';
      }).join('') + '</div>';
    }

    return { chart: chart, legend: legend, nice: nice, fmt: fmt };
  })();
