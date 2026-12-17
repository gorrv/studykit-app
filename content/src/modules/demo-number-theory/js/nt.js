  /* ============================================================
     NT — elementary number theory, instrumented for display.

     Products are taken with BigInt so a toy RSA modulus near 10⁸ never
     loses precision; everything returned to the page is an ordinary
     Number (all values stay below 2⁵³).
     ============================================================ */
  var NT = (function () {
    function mulmod(a, b, m) { return Number((BigInt(a) * BigInt(b)) % BigInt(m)); }
    function mod(a, m) { return ((a % m) + m) % m; }

    function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }

    /* Extended Euclid as the usual table: each row r = s·a + t·b. */
    function egcd(a, b) {
      var rows = [{ q: null, r: a, s: 1, t: 0 }, { q: null, r: b, s: 0, t: 1 }];
      while (rows[rows.length - 1].r !== 0) {
        var p = rows[rows.length - 2], c = rows[rows.length - 1], q = Math.floor(p.r / c.r);
        rows.push({ q: q, r: p.r - q * c.r, s: p.s - q * c.s, t: p.t - q * c.t });
      }
      var g = rows[rows.length - 2];
      return { g: g.r, x: g.s, y: g.t, rows: rows };
    }

    function inverse(a, n) {
      if (n < 2) return null;
      var e = egcd(mod(a, n), n);
      return e.g === 1 ? mod(e.x, n) : null;
    }

    /* Left-to-right square-and-multiply. One step per exponent bit. */
    function modpow(b, e, m) {
      if (m === 1) return { result: 0, steps: [], squarings: 0, mults: 0, bits: e.toString(2) };
      var bits = e.toString(2), acc = 1, steps = [], sq = 0, mu = 0;
      b = mod(b, m);
      for (var i = 0; i < bits.length; i++) {
        var before = acc;
        if (i > 0) { acc = mulmod(acc, acc, m); sq++; }
        var squared = acc;
        if (bits[i] === '1') { acc = i === 0 ? b : mulmod(acc, b, m); if (i > 0) mu++; }
        steps.push({ bit: bits[i], before: before, squared: squared, after: acc, prefix: bits.slice(0, i + 1) });
      }
      return { result: acc, steps: steps, squarings: sq, mults: mu, bits: bits };
    }

    function isPrime(n) {
      if (n < 2 || n !== Math.floor(n)) return false;
      if (n < 4) return true;
      if (n % 2 === 0) return false;
      for (var d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
      return true;
    }

    function factor(n) {
      var out = [], d = 2;
      while (d * d <= n) { var k = 0; while (n % d === 0) { n /= d; k++; } if (k) out.push([d, k]); d += d === 2 ? 1 : 2; }
      if (n > 1) out.push([n, 1]);
      return out;
    }

    function phi(n) {
      return factor(n).reduce(function (acc, pk) { return acc * (pk[0] - 1) * Math.pow(pk[0], pk[1] - 1); }, 1);
    }

    /* Sieve of Eratosthenes. spf[k] = smallest prime factor (0 for 0 and 1),
       rounds = the primes p ≤ √n in the order they do the crossing out. */
    function sieve(n) {
      var spf = new Array(n + 1).fill(0), rounds = [];
      for (var p = 2; p <= n; p++) {
        if (spf[p]) continue;
        spf[p] = p;
        if (p * p <= n) {
          var crossed = [];
          for (var k = p * p; k <= n; k += p) if (!spf[k]) { spf[k] = p; crossed.push(k); }
          rounds.push({ p: p, crossed: crossed });
        }
      }
      return { spf: spf, rounds: rounds, primes: spf.map(function (v, i) { return v === i && i > 1 ? i : 0; }).filter(Boolean) };
    }

    /* Multiplicative order of a mod n (null if a is not a unit). */
    function order(a, n) {
      if (gcd(a, n) !== 1) return null;
      var x = mod(a, n), k = 1;
      while (x !== 1 % n) { x = mulmod(x, a, n); k++; if (k > n) return null; }
      return k;
    }

    /* Cycle decomposition of a map on {0..n-1}: every orbit, following f
       until it repeats. Points that never come back are listed as tails. */
    function orbits(n, f) {
      var seen = new Array(n).fill(false), cycles = [];
      for (var s = 0; s < n; s++) {
        if (seen[s]) continue;
        var path = [], idx = {}, x = s;
        while (!seen[x] && idx[x] === undefined) { idx[x] = path.length; path.push(x); x = f(x); }
        if (idx[x] !== undefined) cycles.push(path.slice(idx[x]));
        path.forEach(function (p) { seen[p] = true; });
      }
      return cycles;
    }

    /* Chinese remainder theorem for two coprime moduli. */
    function crt(r1, m1, r2, m2) {
      var e = egcd(m1, m2);
      if (e.g !== 1) return null;
      var M = m1 * m2;
      var x = mod(r1 + mulmod(mulmod(mod(r2 - r1, M), mod(e.x, M), M), m1, M), M);
      return { x: x, M: M };
    }

    /* Toy RSA with every check spelled out. */
    function rsa(p, q, e, msg) {
      var problems = [];
      if (!isPrime(p)) problems.push('p = ' + p + ' is not prime' + (p > 1 ? ' (' + factor(p).map(function (f) { return f[0] + (f[1] > 1 ? '^' + f[1] : ''); }).join('·') + ')' : '') + '.');
      if (!isPrime(q)) problems.push('q = ' + q + ' is not prime' + (q > 1 ? ' (' + factor(q).map(function (f) { return f[0] + (f[1] > 1 ? '^' + f[1] : ''); }).join('·') + ')' : '') + '.');
      if (p === q && isPrime(p)) problems.push('p and q must be different primes — with p = q, φ(n) is not (p−1)(q−1) and n is trivially factored by a square root.');
      var n = p * q, ph = (p - 1) * (q - 1);
      if (!problems.length) {
        if (e <= 1 || e >= ph) problems.push('e must satisfy 1 < e < φ(n) = ' + ph + '.');
        else if (gcd(e, ph) !== 1) problems.push('gcd(e, φ(n)) = gcd(' + e + ', ' + ph + ') = ' + gcd(e, ph) + ', not 1, so e has no inverse mod φ(n) and there is no decryption exponent.');
        if (msg < 0 || msg >= n) problems.push('The message must be a number with 0 ≤ m < n = ' + n + '.');
      }
      if (problems.length) return { ok: false, problems: problems, n: n, phi: ph };
      var eg = egcd(e, ph), d = mod(eg.x, ph);
      var c = modpow(msg, e, n), back = modpow(c.result, d, n);
      return { ok: true, n: n, phi: ph, d: d, egcd: eg, c: c.result, enc: c, dec: back, back: back.result };
    }

    return { gcd: gcd, egcd: egcd, inverse: inverse, modpow: modpow, mulmod: mulmod, mod: mod, isPrime: isPrime,
             factor: factor, phi: phi, sieve: sieve, order: order, orbits: orbits, crt: crt, rsa: rsa };
  })();
