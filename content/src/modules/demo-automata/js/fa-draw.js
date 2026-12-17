  /* ============================================================
     FA_DRAW — state diagrams as SVG.

     Layout is layered: a state's column is its breadth-first distance
     from the start, so the picture reads left to right in the order the
     machine can reach things. Parallel edges are merged into one arrow
     with a combined label; edges that run backwards, skip columns or
     have a partner in the other direction are drawn as arcs so they do
     not sit on top of anything else.

     m = { n, start, accept(q) → bool, edges:[{from,to,label,eps}],
           name(q) → string }
     o = { on:{q:1}, onEdges:{'a>b':1}, dead:{q:1}, small:bool }
     ============================================================ */
  var FA_DRAW = (function () {
    function layout(m) {
      var layer = new Array(m.n).fill(-1), order = [m.start];
      layer[m.start] = 0;
      for (var k = 0; k < order.length; k++) {
        var q = order[k];
        m.edges.forEach(function (e) {
          if (e.from === q && layer[e.to] < 0) { layer[e.to] = layer[q] + 1; order.push(e.to); }
        });
      }
      var maxL = Math.max.apply(null, layer);
      for (var q2 = 0; q2 < m.n; q2++) if (layer[q2] < 0) layer[q2] = maxL + 1;
      var cols = {};
      order.concat(Array.from({ length: m.n }, function (_, i) { return i; }).filter(function (i) { return order.indexOf(i) < 0; }))
        .forEach(function (q3) { (cols[layer[q3]] = cols[layer[q3]] || []).push(q3); });
      return { layer: layer, cols: cols };
    }

    function svg(m, o) {
      o = o || {};
      var L = layout(m), R = o.small ? 15 : 19, DX = o.small ? 74 : 104, DY = o.small ? 62 : 78;
      var nCols = Object.keys(L.cols).length, maxRows = Math.max.apply(null, Object.keys(L.cols).map(function (k) { return L.cols[k].length; }));
      var W = 70 + (nCols - 1) * DX + 50, H = Math.max(150, maxRows * DY + 90);
      var pos = [];
      Object.keys(L.cols).forEach(function (c) {
        var col = L.cols[c];
        col.forEach(function (q, i) { pos[q] = { x: 56 + Number(c) * DX, y: H / 2 + (i - (col.length - 1) / 2) * DY }; });
      });

      /* merge parallel edges */
      var merged = {}, list = [];
      m.edges.forEach(function (e) {
        var k = e.from + '>' + e.to;
        if (!merged[k]) { merged[k] = { from: e.from, to: e.to, labels: [], eps: true }; list.push(merged[k]); }
        if (merged[k].labels.indexOf(e.label) < 0) merged[k].labels.push(e.label);
        if (!e.eps) merged[k].eps = false;
      });

      var out = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" style="max-width:' + Math.round(W * 1.15) + 'px" role="img" aria-label="state diagram">';
      var labels = '';
      list.forEach(function (e) {
        var on = o.onEdges && o.onEdges[e.from + '>' + e.to];
        var a = pos[e.from], b = pos[e.to], cls = 'vz-edge' + (e.eps ? ' eps' : '') + (on ? ' on' : '');
        var text = e.labels.join(',');
        var lc = 'vz-elab' + (on ? ' on' : '');
        if (e.from === e.to) {
          var lx = a.x, ly = a.y - R;
          out += '<path class="' + cls + '" d="M' + (lx - 7) + ' ' + (ly + 2) + ' C' + (lx - 30) + ' ' + (ly - 40) + ' ' + (lx + 30) + ' ' + (ly - 40) + ' ' + (lx + 7) + ' ' + (ly + 2) + '"/>';
          out += head(lx + 7, ly + 2, lx + 20, ly - 22, on);
          labels += '<text class="' + lc + '" x="' + lx + '" y="' + (ly - 33) + '" text-anchor="middle">' + esc(text) + '</text>';
          return;
        }
        var dl = L.layer[e.to] - L.layer[e.from];
        var twin = merged[e.to + '>' + e.from];
        var sameCol = dl === 0;
        var bend = 0;
        if (twin) bend = 16;
        if (dl < 0 || dl > 1 || (sameCol && Math.abs(a.y - b.y) > DY * 1.2)) bend = 22 + 9 * Math.abs(dl);
        if (sameCol) bend = Math.max(bend, 26);
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
        var px = -dy / len, py = dx / len;
        var cx = (a.x + b.x) / 2 + px * bend * 2, cy = (a.y + b.y) / 2 + py * bend * 2;
        var s = toward(a, cx, cy, R), t = toward(b, cx, cy, R + 1);
        out += '<path class="' + cls + '" d="M' + s.x.toFixed(1) + ' ' + s.y.toFixed(1) + ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + t.x.toFixed(1) + ' ' + t.y.toFixed(1) + '"/>';
        out += head(t.x, t.y, cx, cy, on);
        var mx = (a.x + b.x) / 2 + px * bend, my = (a.y + b.y) / 2 + py * bend;
        if (!bend) { mx += px * 9; my += py * 9 - 2; }
        labels += '<text class="' + lc + '" x="' + mx.toFixed(1) + '" y="' + (my + 4).toFixed(1) + '" text-anchor="middle">' + esc(text) + '</text>';
      });

      /* start arrow */
      var s0 = pos[m.start];
      out += '<line class="vz-start" x1="' + (s0.x - R - 26) + '" y1="' + s0.y + '" x2="' + (s0.x - R - 2) + '" y2="' + s0.y + '"/>' + head(s0.x - R - 1, s0.y, s0.x - R - 30, s0.y, false);

      for (var q = 0; q < m.n; q++) {
        var p = pos[q], c = 'vz-node' + (o.on && o.on[q] ? ' on' : o.dead && o.dead[q] ? ' dead' : '');
        out += '<circle class="' + c + '" cx="' + p.x + '" cy="' + p.y + '" r="' + R + '"/>';
        if (m.accept(q)) out += '<circle class="vz-ring" cx="' + p.x + '" cy="' + p.y + '" r="' + (R - 4) + '"/>';
        var nm = m.name(q);
        out += '<text class="vz-ntext' + (nm.length > 3 ? ' sm' : '') + '" x="' + p.x + '" y="' + (p.y + 4) + '" text-anchor="middle">' + esc(nm) + '</text>';
      }
      return out + labels + '</svg>';
    }

    function toward(p, x, y, r) {
      var dx = x - p.x, dy = y - p.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
      return { x: p.x + dx / l * r, y: p.y + dy / l * r };
    }
    /* Arrowhead at (x,y), pointing away from (fx,fy). */
    function head(x, y, fx, fy, on) {
      var dx = x - fx, dy = y - fy, l = Math.sqrt(dx * dx + dy * dy) || 1;
      dx /= l; dy /= l;
      var bx = x - dx * 9, by = y - dy * 9;
      return '<path class="vz-head' + (on ? ' on' : '') + '" d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' L' + (bx - dy * 4.5).toFixed(1) + ' ' + (by + dx * 4.5).toFixed(1) +
        ' L' + (bx + dy * 4.5).toFixed(1) + ' ' + (by - dx * 4.5).toFixed(1) + ' Z"/>';
    }

    /* Adapters from the engines' machines to the drawing format. */
    function fromNFA(nfa) {
      return { n: nfa.n, start: nfa.start, accept: function (q) { return q === nfa.accept; },
        edges: nfa.edges.map(function (e) { return { from: e.from, to: e.to, label: e.c === null ? 'ε' : e.c, eps: e.c === null }; }),
        name: function (q) { return 'q' + q; } };
    }
    function fromDFA(d, limit, prefix) {
      var n = limit === undefined ? d.n : limit, edges = [];
      for (var q = 0; q < n; q++) d.alpha.forEach(function (c) {
        var t = d.delta[q] ? d.delta[q][c] : undefined;
        if (t !== undefined && t < n) edges.push({ from: q, to: t, label: c, eps: false });
      });
      return { n: n, start: 0, accept: function (q) { return d.accept[q]; }, edges: edges,
        name: function (q) { return (prefix || 'D') + q; } };
    }

    return { svg: svg, fromNFA: fromNFA, fromDFA: fromDFA };
  })();
