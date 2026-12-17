  /* ============================================================
     QUESTION BANK — sized to be done by hand, marked by nt.js.
     ============================================================ */
  function ntNumCheck(ans) {
    return function (v) { var m = String(v).replace(/,/g, '').match(/-?\d+/g); return { ok: !!m && m.length === 1 && Number(m[0]) === ans }; };
  }
  var NT_SMALL_PRIMES = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61];

  QZ_GEN.push({ topic: 'euclid', make: function () {
    var g = qzInt(2, 12), a = g * qzInt(5, 40), b = g * qzInt(5, 40);
    if (a === b) throw new Error('trivial');
    var ans = NT.gcd(a, b), e = NT.egcd(Math.max(a, b), Math.min(a, b));
    return { topic: 'Euclid', prompt: 'What is gcd(' + a + ', ' + b + ')?', answer: String(ans), check: ntNumCheck(ans), placeholder: 'a whole number',
      explain: 'Divide and keep the remainder: ' + e.rows.slice(2).map(function (r, i) { return ntFmt(e.rows[i].r) + ' = ' + r.q + '·' + ntFmt(e.rows[i + 1].r) + ' + ' + ntFmt(r.r); }).join('; ') +
        '. The last non-zero remainder is ' + ans + '.' };
  } });

  QZ_GEN.push({ topic: 'euclid', make: function () {
    var n = qzPick([7, 9, 10, 11, 12, 13, 15, 17, 19, 20, 21, 23, 26]), a = qzInt(2, n - 1), inv = NT.inverse(a, n);
    var ans = inv === null ? 'none' : String(inv);
    return { topic: 'Inverses', prompt: 'Find the inverse of ' + a + ' modulo ' + n + ' — the x in 0…' + (n - 1) + ' with ' + a + 'x ≡ 1 (mod ' + n + '). If there is none, type <code>none</code>.',
      answer: ans, placeholder: 'a number, or none',
      check: inv === null ? function (v) { return { ok: /^\s*(none|no|nil|-)\s*$/i.test(String(v)) }; } : ntNumCheck(inv),
      explain: inv === null ? 'gcd(' + a + ', ' + n + ') = ' + NT.gcd(a, n) + ' ≠ 1, so every multiple of ' + a + ' is a multiple of that gcd modulo ' + n + ' and can never be 1.'
        : 'Extended Euclid gives ' + a + '·' + inv + ' = ' + a * inv + ' = ' + Math.floor(a * inv / n) + '·' + n + ' + 1.' };
  } });

  QZ_GEN.push({ topic: 'modular', make: function () {
    var n = qzPick([8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 24, 25, 27, 30, 35, 36, 45, 49, 77, 91, 100]), ans = NT.phi(n);
    return { topic: "Euler's totient", prompt: 'What is φ(' + n + ') — how many of 1…' + n + ' are coprime to ' + n + '?', answer: String(ans), check: ntNumCheck(ans), placeholder: 'a whole number',
      explain: n + ' = ' + NT.factor(n).map(function (f) { return f[0] + (f[1] > 1 ? '^' + f[1] : ''); }).join('·') + ', and φ multiplies over prime powers with φ(p^k) = p^k − p^(k−1). That gives ' + ans + '.' };
  } });

  QZ_GEN.push({ topic: 'modular', make: function () {
    var n = qzPick([7, 9, 10, 11, 13, 14, 15, 17, 18, 19]), a = qzInt(2, n - 1), o = NT.order(a, n);
    if (o === null) throw new Error('not a unit');
    var pw = [], x = 1; for (var k = 1; k <= o; k++) { x = NT.mulmod(x, a, n); pw.push(x); }
    return { topic: 'Orders', prompt: 'What is the multiplicative order of ' + a + ' modulo ' + n + ' — the least k ≥ 1 with ' + a + '<sup>k</sup> ≡ 1?', answer: String(o), check: ntNumCheck(o), placeholder: 'a whole number',
      explain: 'The powers of ' + a + ' are ' + pw.join(', ') + ' — back to 1 after ' + o + ' steps. As always, the order divides φ(' + n + ') = ' + NT.phi(n) + '.' };
  } });

  QZ_GEN.push({ topic: 'power', make: function () {
    var m = qzPick([7, 11, 13, 17, 19, 23, 29, 31]), b = qzInt(2, m - 1), e = qzInt(5, 40), r = NT.modpow(b, e, m);
    return { topic: 'Modular powers', prompt: 'Compute ' + b + '<sup>' + e + '</sup> mod ' + m + '.', answer: String(r.result), check: ntNumCheck(r.result), placeholder: 'a number below ' + m,
      explain: e + ' = ' + r.bits + '₂. Square-and-multiply: ' + r.steps.map(function (s) { return s.after; }).join(' → ') + '. ' +
        'Since ' + m + ' is prime, Fermat also lets you reduce the exponent mod ' + (m - 1) + ': ' + b + '^' + (e % (m - 1)) + '.' };
  } });

  QZ_GEN.push({ topic: 'power', make: function () {
    var e = qzInt(9, 300), r = NT.modpow(3, e, 1000003), total = r.squarings + r.mults;
    return { topic: 'Counting multiplications', prompt: 'How many modular multiplications (squarings included) does left-to-right square-and-multiply use for an exponent of ' + e + '? The first step just loads the base and costs nothing.',
      answer: String(total), check: ntNumCheck(total), placeholder: 'a whole number',
      explain: e + ' = ' + r.bits + '₂ has ' + r.bits.length + ' bits and ' + (r.bits.split('1').length - 1) + ' ones. Every bit after the first costs a squaring (' + r.squarings + '), and every 1 after the first a multiply (' + r.mults + '): ' + total + ' in all, against ' + (e - 1) + ' for repeated multiplication.' };
  } });

  QZ_GEN.push({ topic: 'rsa', make: function () {
    var p = qzPick(NT_SMALL_PRIMES), q = qzPick(NT_SMALL_PRIMES);
    if (p === q) throw new Error('equal primes');
    var ph = (p - 1) * (q - 1), e = qzPick([3, 5, 7, 11, 13, 17]);
    if (NT.gcd(e, ph) !== 1) throw new Error('bad e');
    var d = NT.inverse(e, ph);
    return { topic: 'RSA keys', prompt: 'p = ' + p + ', q = ' + q + ', e = ' + e + '. What is the private exponent d?', answer: String(d), check: ntNumCheck(d), placeholder: 'a whole number',
      explain: 'φ(n) = ' + (p - 1) + '·' + (q - 1) + ' = ' + ph + ', and d is the inverse of ' + e + ' mod ' + ph + ': ' + e + '·' + d + ' = ' + e * d + ' = ' + Math.floor(e * d / ph) + '·' + ph + ' + 1.' };
  } });

  QZ_GEN.push({ topic: 'rsa', make: function () {
    var p = qzPick([5, 7, 11, 13]), q = qzPick([3, 5, 7, 11]);
    if (p === q) throw new Error('equal primes');
    var n = p * q, ph = (p - 1) * (q - 1), e = qzPick([3, 5, 7]);
    if (NT.gcd(e, ph) !== 1) throw new Error('bad e');
    var m = qzInt(2, n - 1), c = NT.modpow(m, e, n).result;
    return { topic: 'RSA encryption', prompt: 'The public key is n = ' + n + ', e = ' + e + '. Encrypt the message m = ' + m + '.', answer: String(c), check: ntNumCheck(c), placeholder: 'a number below ' + n,
      explain: 'c = ' + m + '^' + e + ' mod ' + n + ' = ' + c + '. Decrypting with d = ' + NT.inverse(e, ph) + ' gives ' + c + '^' + NT.inverse(e, ph) + ' mod ' + n + ' = ' + NT.modpow(c, NT.inverse(e, ph), n).result + ' — the message back.' };
  } });

  QZ_GEN.push({ topic: 'modular', make: function () {
    var m1 = qzPick([3, 4, 5, 7]), m2 = qzPick([5, 7, 8, 9, 11]);
    if (NT.gcd(m1, m2) !== 1) throw new Error('not coprime');
    var r1 = qzInt(0, m1 - 1), r2 = qzInt(0, m2 - 1), s = NT.crt(r1, m1, r2, m2);
    return { topic: 'Chinese remainders', prompt: 'Find the x in 0…' + (s.M - 1) + ' with x ≡ ' + r1 + ' (mod ' + m1 + ') and x ≡ ' + r2 + ' (mod ' + m2 + ').', answer: String(s.x), check: ntNumCheck(s.x), placeholder: 'a whole number',
      explain: 'Because ' + m1 + ' and ' + m2 + ' are coprime there is exactly one solution below ' + s.M + '. List the numbers ≡ ' + r2 + ' mod ' + m2 + ' (' + [0, 1, 2, 3].map(function (k) { return r2 + k * m2; }).join(', ') + ', …) and keep the one that is ' + r1 + ' mod ' + m1 + ': ' + s.x + '.' };
  } });
