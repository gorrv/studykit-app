  /* ============================================================
     NUMBER THEORY — tool runners. Engine: nt.js.
     ============================================================ */
  function ntInt(id, lo, hi, what) {
    var raw = String(kitVal(id)).trim(), v = Number(raw);
    if (raw === '' || !Number.isInteger(v)) throw new Error(what + ' must be a whole number.');
    if (v < lo || v > hi) throw new Error(what + ' must be between ' + lo.toLocaleString('en-GB') + ' and ' + hi.toLocaleString('en-GB') + '.');
    return v;
  }
  function ntFmt(v) { return Number(v).toLocaleString('en-GB'); }

  /* ---------- Euclid: ladder + tiling ---------- */
  var NT_TILE = ['vz-s1', 'vz-s3', 'vz-s5', 'vz-s4', 'vz-s6', 'vz-s2', 'vz-s7', 'vz-s8'];

  /* Cut the a×b rectangle into squares, largest first: each division step
     of Euclid's algorithm is one run of equal squares. */
  function ntTiling(a, b, upto) {
    var W = 600, H = Math.max(80, Math.min(300, W * b / a)), sx = W / a, sy = H / b, sc = Math.min(sx, sy);
    var w = a * sc, h = b * sc;
    var s = '<svg class="vz-svg" viewBox="-2 -2 ' + (w + 4) + ' ' + (h + 4) + '" style="max-width:' + Math.round(w + 4) + 'px; margin:0 auto" role="img" aria-label="rectangle cut into squares">';
    s += '<rect class="nt-frame" x="0" y="0" width="' + w + '" height="' + h + '"/>';
    var x = 0, y = 0, cw = a, ch = b, step = 0, drawn = 0;
    while (cw > 0 && ch > 0 && step < upto && drawn < 240) {
      var side = Math.min(cw, ch), k = Math.floor(Math.max(cw, ch) / side), cls = NT_TILE[step % NT_TILE.length];
      for (var i = 0; i < k && drawn < 240; i++, drawn++) {
        var px = cw >= ch ? x + i * side : x, py = cw >= ch ? y : y + i * side;
        s += '<rect class="nt-sq ' + cls + '" x="' + (px * sc).toFixed(2) + '" y="' + (py * sc).toFixed(2) + '" width="' + (side * sc).toFixed(2) + '" height="' + (side * sc).toFixed(2) + '"/>';
        if (side * sc > 26 && i < 6) s += '<text class="nt-sqlab" x="' + ((px + side / 2) * sc).toFixed(1) + '" y="' + ((py + side / 2) * sc + 4).toFixed(1) + '" text-anchor="middle">' + side + '</text>';
      }
      if (cw >= ch) { x += k * side; cw -= k * side; } else { y += k * side; ch -= k * side; }
      step++;
    }
    return s + '</svg>';
  }

  function euclidTool() {
    var out = document.getElementById('eu-output'), a, b;
    try { a = ntInt('eu-a', 1, 1e9, 'a'); b = ntInt('eu-b', 1, 1e9, 'b'); } catch (e) { out.innerHTML = kitErr(e.message); return; }
    var e = NT.egcd(a, b), rows = e.rows, total = rows.length - 1;   // frame k: rows 0..k+1 revealed
    kitPlayer('euclidTool', out, total, function (f) {
      var shown = f + 1;
      var tr = '<tr><th>i</th><th>q</th><th>r</th><th>s</th><th>t</th><th class="l">check: r = s·' + a + ' + t·' + b + '</th></tr>' + rows.map(function (r, i) {
        var cls = i > shown ? ' class="ix-future"' : i === shown ? ' class="ix-now"' : '';
        return '<tr' + cls + '><td>' + i + '</td><td>' + (r.q === null ? '' : r.q) + '</td><td>' + ntFmt(r.r) + '</td><td>' + r.s + '</td><td>' + r.t +
          '</td><td class="l vz-mono">' + ntFmt(r.r) + ' = ' + r.s + '·' + a + ' + ' + r.t + '·' + b + '</td></tr>';
      }).join('');
      var cur = rows[shown], prev = rows[shown - 1], pp = rows[shown - 2];
      var note = shown === 1 ? 'Start with the two rows a = 1·a + 0·b and b = 0·a + 1·b.'
        : ntFmt(pp.r) + ' = ' + cur.q + ' × ' + ntFmt(prev.r) + ' + ' + ntFmt(cur.r) + '. Subtract ' + cur.q + ' times the previous row from the one before it — the s and t columns follow along.' +
          (cur.r === 0 ? ' Remainder 0: the last non-zero remainder, ' + ntFmt(e.g) + ', is the gcd.' : '');
      var tiles = a / b < 60 && b / a < 60 ? '<div class="ix-canvas">' + ntTiling(Math.max(a, b), Math.min(a, b), Math.max(1, shown - 1)) + '</div>' : '';
      return tiles + '<div class="vz-note">' + esc(note) + '</div><table class="trace-table">' + tr + '</table>';
    }, {
      sig: a + '|' + b,
      label: function (f) { return 'division <strong>' + f + '</strong> of ' + (total - 1); },
      after: '<div class="verdict safe">gcd(' + ntFmt(a) + ', ' + ntFmt(b) + ') = ' + ntFmt(e.g) + ' = (' + e.x + ')·' + ntFmt(a) + ' + (' + e.y + ')·' + ntFmt(b) + '</div>' +
        (e.g === 1 ? '<p class="tool-note">The gcd is 1, so ' + ntFmt(a) + ' has an inverse modulo ' + ntFmt(b) + ': it is s mod ' + ntFmt(b) + ' = <strong>' + ntFmt(NT.inverse(a, b)) + '</strong>.</p>'
                   : '<p class="tool-note">The gcd is not 1, so neither number has an inverse modulo the other.</p>')
    });
  }

  /* ---------- sieve ---------- */
  function sieveTool() {
    var out = document.getElementById('sv-output');
    var n = kitNum('sv-n', 20, 400, 120);
    var S = NT.sieve(n), total = S.rounds.length + 1, cols = n <= 100 ? 10 : 20;
    kitPlayer('sieveTool', out, total, function (f) {
      var done = S.rounds.slice(0, f), crossedBy = {}, now = f ? S.rounds[f - 1].p : null;
      done.forEach(function (r) { r.crossed.forEach(function (k) { crossedBy[k] = r.p; }); });
      var size = cols === 10 ? 52 : 30, W = cols * size, rows = Math.ceil(n / cols), H = rows * size;
      var svg = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + H + '" style="max-width:' + W + 'px; margin:0 auto" role="img" aria-label="sieve grid">';
      for (var k = 1; k <= n; k++) {
        var x = ((k - 1) % cols) * size, y = Math.floor((k - 1) / cols) * size, c = 'nt-cell';
        if (k === 1) c += ' one';
        else if (crossedBy[k]) c += crossedBy[k] === now ? ' now' : ' out';
        else if (S.spf[k] === k && (k === now ? true : f === total - 1 || done.some(function (r) { return r.p === k; }))) c += ' prime';
        svg += '<rect class="' + c + '" x="' + (x + 1) + '" y="' + (y + 1) + '" width="' + (size - 2) + '" height="' + (size - 2) + '" rx="4"/>' +
          '<text class="nt-celltext' + (crossedBy[k] ? ' dim' : '') + '" x="' + (x + size / 2) + '" y="' + (y + size / 2 + 4) + '" text-anchor="middle">' + k + '</text>';
      }
      svg += '</svg>';
      var note = f === 0 ? 'Every number from 2 to ' + n + ' starts as a candidate. 1 is neither prime nor composite.'
        : now + ' survived every earlier round, so it is prime. Cross out its multiples, starting at ' + now + '² = ' + now * now +
          ' — smaller multiples were already removed by smaller primes. ' + S.rounds[f - 1].crossed.length + ' new numbers crossed out.';
      if (f === total - 1) note += ' The next prime squared is larger than ' + n + ', so every number still standing is prime.';
      return '<div class="ix-canvas">' + svg + '</div><div class="vz-note">' + esc(note) + '</div>';
    }, {
      sig: n,
      label: function (f) { return f === 0 ? 'before sieving' : 'crossing out multiples of <strong>' + S.rounds[f - 1].p + '</strong>'; },
      after: '<div class="vz-stats"><div class="vz-stat good"><b>' + S.primes.length + '</b><span>primes up to ' + n + '</span></div>' +
        '<div class="vz-stat"><b>' + (n / Math.log(n)).toFixed(1) + '</b><span>n / ln n estimate</span></div>' +
        '<div class="vz-stat"><b>' + Math.floor(Math.sqrt(n)) + '</b><span>only need primes ≤ √n</span></div></div>'
    });
  }

  /* ---------- clock arithmetic ---------- */
  function clockTool() {
    var out = document.getElementById('ck-output');
    var n = kitNum('ck-n', 2, 36, 12), a = kitNum('ck-a', 0, 36, 5), op = kitVal('ck-op') || 'mul';
    a = a % n;
    var lab = document.getElementById('ck-a-v'); if (lab) lab.textContent = a;
    var f = op === 'add' ? function (x) { return (x + a) % n; } : op === 'mul' ? function (x) { return NT.mulmod(x, a, n); } : null;
    var cx = 230, cy = 230, R = 180, W = 460;
    var P = function (k) { var t = -Math.PI / 2 + 2 * Math.PI * k / n; return { x: cx + R * Math.cos(t), y: cy + R * Math.sin(t) }; };
    var s = '<svg class="vz-svg" viewBox="0 0 ' + W + ' ' + W + '" style="max-width:440px; margin:0 auto" role="img" aria-label="clock diagram">';
    s += '<circle class="nt-dial" cx="' + cx + '" cy="' + cy + '" r="' + R + '"/>';
    var hi = {}, arrows = [];
    if (op === 'pow') {
      /* the powers a, a², a³, … walk around the clock until they repeat */
      var x = a % n, seen = {}, seq = [];
      for (var k = 1; k <= n + 1 && seen[x] === undefined; k++) { seen[x] = k; seq.push(x); x = NT.mulmod(x, a, n); }
      seq.forEach(function (v, i) { hi[v] = 1; arrows.push([v, i + 1 < seq.length ? seq[i + 1] : x]); });
    } else {
      for (var q = 0; q < n; q++) arrows.push([q, f(q)]);
    }
    arrows.forEach(function (ar) {
      var p = P(ar[0]), t = P(ar[1]);
      if (ar[0] === ar[1]) {
        var ox = (p.x - cx) / R, oy = (p.y - cy) / R;
        s += '<circle class="nt-arrow" cx="' + (p.x + ox * 22).toFixed(1) + '" cy="' + (p.y + oy * 22).toFixed(1) + '" r="11"/>';
        return;
      }
      var dx = t.x - p.x, dy = t.y - p.y, l = Math.sqrt(dx * dx + dy * dy);
      var ex = t.x - dx / l * 15, ey = t.y - dy / l * 15, sx0 = p.x + dx / l * 15, sy0 = p.y + dy / l * 15;
      var mx = (sx0 + ex) / 2 + (cx - (sx0 + ex) / 2) * 0.18, my = (sy0 + ey) / 2 + (cy - (sy0 + ey) / 2) * 0.18;
      s += '<path class="nt-arrow' + (op === 'pow' ? ' on' : '') + '" d="M' + sx0.toFixed(1) + ' ' + sy0.toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1) + '"/>';
      var hx = ex - mx, hy = ey - my, hl = Math.sqrt(hx * hx + hy * hy) || 1; hx /= hl; hy /= hl;
      s += '<path class="nt-ahead' + (op === 'pow' ? ' on' : '') + '" d="M' + ex.toFixed(1) + ' ' + ey.toFixed(1) + ' L' + (ex - hx * 8 - hy * 4).toFixed(1) + ' ' + (ey - hy * 8 + hx * 4).toFixed(1) + ' L' + (ex - hx * 8 + hy * 4).toFixed(1) + ' ' + (ey - hy * 8 - hx * 4).toFixed(1) + ' Z"/>';
    });
    var units = 0;
    for (var v = 0; v < n; v++) {
      var p = P(v), unit = NT.gcd(v, n) === 1;
      if (unit) units++;
      var c = 'vz-node' + (op === 'pow' ? (hi[v] ? ' on' : '') : op === 'mul' ? (unit ? ' path' : ' dead') : '');
      if (v === a) c = 'vz-node hit';
      s += '<circle class="' + c + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="14"/><text class="vz-ntext" x="' + p.x.toFixed(1) + '" y="' + (p.y + 4).toFixed(1) + '" text-anchor="middle">' + v + '</text>';
    }
    s += '<text class="nt-centre" x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle">ℤ/' + n + '</text></svg>';

    var stats = '', verdict = '';
    var inv = NT.inverse(a, n), ord = NT.order(a, n);
    if (op === 'add') {
      var cyc = NT.orbits(n, f), g = NT.gcd(a, n);
      verdict = 'x ↦ x + ' + a + ' splits the clock into ' + cyc.length + ' cycle' + (cyc.length === 1 ? '' : 's') + ' of length ' + (n / g) + ' — that is n / gcd(a, n) = ' + n + ' / ' + g + '. ' +
        (g === 1 ? 'Because gcd = 1, repeatedly adding ' + a + ' visits every hour.' : 'Because gcd > 1, adding ' + a + ' can never reach the hours in other cycles.');
    } else if (op === 'mul') {
      var cycM = NT.orbits(n, f);
      verdict = 'x ↦ ' + a + 'x ' + (inv !== null ? 'is a bijection: every hour has exactly one arrow in, and ' + a + '⁻¹ = ' + inv + ' (mod ' + n + ') runs the arrows backwards. It splits the clock into ' + cycM.length + ' cycles.'
        : 'is not a bijection: gcd(' + a + ', ' + n + ') = ' + NT.gcd(a, n) + ', so some hours are hit twice and others never — and ' + a + ' has no inverse mod ' + n + '.');
    } else {
      verdict = ord !== null ? 'The powers of ' + a + ' cycle with period ' + ord + ' (the order of ' + a + ' mod ' + n + '), and ' + ord + ' divides φ(' + n + ') = ' + NT.phi(n) + '.' + (ord === NT.phi(n) ? ' Every unit is a power of ' + a + ': it is a generator.' : '')
        : a + ' shares a factor with ' + n + ', so its powers never return to 1; they fall into the cycle shown.';
    }
    stats = '<div class="vz-stats"><div class="vz-stat"><b>' + units + '</b><span>units (φ(' + n + '))</span></div>' +
      '<div class="vz-stat ' + (inv !== null ? 'good' : 'bad') + '"><b>' + (inv !== null ? inv : 'none') + '</b><span>' + a + '⁻¹ mod ' + n + '</span></div>' +
      '<div class="vz-stat"><b>' + (ord !== null ? ord : '—') + '</b><span>order of ' + a + '</span></div></div>';
    out.innerHTML = '<div class="ix-canvas">' + s + '</div>' + stats + '<div class="verdict safe">' + esc(verdict) + '</div>' +
      (op === 'mul' ? PLOT.legend([{ cls: 'vz-s1 box', label: 'units: gcd(x, ' + n + ') = 1' }, { cls: 'vz-s9 box', label: 'non-units' }]) : '');
  }

  /* ---------- square and multiply ---------- */
  function modexpTool() {
    var out = document.getElementById('me-output'), b, e, m;
    try { b = ntInt('me-b', 0, 1e9, 'The base'); e = ntInt('me-e', 0, 1e9, 'The exponent'); m = ntInt('me-m', 1, 1e9, 'The modulus'); }
    catch (err) { out.innerHTML = kitErr(err.message); return; }
    var r = NT.modpow(b, e, m);
    if (!r.steps.length) { out.innerHTML = '<div class="verdict safe">Everything is 0 modulo 1.</div>'; return; }
    var total = r.steps.length;
    kitPlayer('modexpTool', out, total, function (f) {
      var bits = r.bits.split('').map(function (c, i) {
        return '<div class="vz-cell ' + (i === f ? 'here' : c === '1' ? 'one' : 'zero') + (i > f ? ' read' : '') + '">' + c + '</div>';
      }).join('');
      var st = r.steps[f], ex = parseInt(st.prefix, 2);
      var note = f === 0 ? 'The leading bit is always 1: start with the base itself, ' + ntFmt(b % m) + '. (Exponent so far: 1.)'
        : 'Square: ' + ntFmt(st.before) + '² ≡ ' + ntFmt(st.squared) + '. ' + (st.bit === '1' ? 'Bit is 1, so multiply by the base: ' + ntFmt(st.squared) + ' × ' + ntFmt(b % m) + ' ≡ ' + ntFmt(st.after) + '. ' : 'Bit is 0, so no multiply. ') +
          'We now hold ' + b + '^' + ex + ' mod ' + m + '.';
      var rows = '<tr><th>bit</th><th>exponent so far</th><th>after squaring</th><th>after multiplying</th></tr>' + r.steps.map(function (s2, i) {
        var cls = i > f ? ' class="ix-future"' : i === f ? ' class="ix-now"' : '';
        return '<tr' + cls + '><td>' + s2.bit + '</td><td>' + ntFmt(parseInt(s2.prefix, 2)) + ' (' + s2.prefix + '₂)</td><td>' + (i ? ntFmt(s2.squared) : '—') + '</td><td>' + (s2.bit === '1' && i ? ntFmt(s2.after) : i ? '—' : ntFmt(s2.after)) + '</td></tr>';
      }).join('');
      return '<div class="vz-tape">' + bits + '</div><div class="vz-note">' + esc(note) + '</div><table class="trace-table">' + rows + '</table>';
    }, {
      sig: [b, e, m].join('|'),
      label: function (f) { return 'bit <strong>' + (f + 1) + '</strong> of ' + total; },
      after: '<div class="vz-stats"><div class="vz-stat good"><b>' + ntFmt(r.result) + '</b><span>' + b + '^' + e + ' mod ' + m + '</span></div>' +
        '<div class="vz-stat"><b>' + r.squarings + ' + ' + r.mults + '</b><span>squarings + multiplies</span></div>' +
        '<div class="vz-stat bad"><b>' + ntFmt(Math.max(0, e - 1)) + '</b><span>naive multiplies</span></div></div>'
    });
  }

  /* ---------- toy RSA ---------- */
  function rsaPreset(sel) {
    if (!sel.value) return;
    var v = sel.value.split(',');
    ['rs-p', 'rs-q', 'rs-e', 'rs-m'].forEach(function (id, i) { document.getElementById(id).value = v[i]; });
    rsaTool();
  }
  function rsaTool() {
    var out = document.getElementById('rs-output'), p, q, e, msg;
    try { p = ntInt('rs-p', 2, 50000, 'p'); q = ntInt('rs-q', 2, 50000, 'q'); e = ntInt('rs-e', 2, 1e9, 'e'); msg = ntInt('rs-m', 0, 2.5e9, 'The message'); }
    catch (err) { out.innerHTML = kitErr(err.message); return; }
    var R = NT.rsa(p, q, e, msg);
    if (!R.ok) {
      out.innerHTML = '<div class="verdict bad"><strong>These parameters do not make an RSA key.</strong><br>' + R.problems.map(esc).join('<br>') + '</div>' +
        '<p class="tool-note">Fix the inputs above; everything recomputes as you type.</p>';
      return;
    }
    var step = function (n, title, body) { return '<div class="xl-step"><div class="xl-step-n">' + n + '</div><div class="xl-step-body"><strong>' + title + '</strong><br>' + body + '</div></div>'; };
    out.innerHTML = '<div class="xl-walk">' +
      step(1, 'Public modulus', 'n = p·q = ' + ntFmt(p) + ' × ' + ntFmt(q) + ' = <strong>' + ntFmt(R.n) + '</strong>') +
      step(2, 'Totient', 'φ(n) = (p−1)(q−1) = ' + ntFmt(p - 1) + ' × ' + ntFmt(q - 1) + ' = <strong>' + ntFmt(R.phi) + '</strong>') +
      step(3, 'Private exponent', 'd = e⁻¹ mod φ(n). Extended Euclid gives ' + R.egcd.x + '·' + e + ' + ' + R.egcd.y + '·' + ntFmt(R.phi) + ' = 1, so d = <strong>' + ntFmt(R.d) + '</strong>' +
        '<div class="tool-note">check: e·d = ' + (BigInt(e) * BigInt(R.d)).toString() + ' ≡ ' + NT.mulmod(e, R.d, R.phi) + ' (mod φ(n))</div>') +
      step(4, 'Encrypt with the public key (n, e)', 'c = m^e mod n = ' + ntFmt(msg) + '^' + e + ' mod ' + ntFmt(R.n) + ' = <strong>' + ntFmt(R.c) + '</strong>' +
        '<div class="tool-note">' + R.enc.squarings + ' squarings and ' + R.enc.mults + ' multiplications</div>') +
      step(5, 'Decrypt with the private key d', 'c^d mod n = ' + ntFmt(R.c) + '^' + ntFmt(R.d) + ' mod ' + ntFmt(R.n) + ' = <strong>' + ntFmt(R.back) + '</strong>' +
        '<div class="tool-note">' + R.dec.squarings + ' squarings and ' + R.dec.mults + ' multiplications</div>') +
      '</div>' +
      '<div class="xl-result' + (R.back === msg ? '' : ' miss') + '">' + (R.back === msg ? '✓ Decryption recovers the message: ' + ntFmt(msg) + '.' : '✗ Decryption gave ' + ntFmt(R.back) + ', not ' + ntFmt(msg) + '.') + '</div>' +
      '<p class="tool-note">Public: n = ' + ntFmt(R.n) + ', e = ' + e + '. Private: d = ' + ntFmt(R.d) + ' — and p, q, φ(n), any one of which gives d away. Anyone who can factor ' + ntFmt(R.n) +
      ' can repeat step 3; at this size that takes a computer microseconds, which is why real moduli have over 600 digits.</p>';
  }
