'use strict';
/**
 * Numbers With Secrets.
 *
 * Every engine function is compared with a brute-force or BigInt version
 * written here: gcd by trial of every divisor, inverses by search, powers
 * by BigInt's own ** operator, φ by counting, primes by trial division.
 */
const { loadModule, Suite, checkStructure, checkQuestionBank } = require('./lib/harness');

const bruteGcd = (a, b) => { for (let d = Math.min(a, b); d >= 1; d--) if (a % d === 0 && b % d === 0) return d; return Math.max(a, b); };
const bruteInv = (a, n) => { for (let x = 0; x < n; x++) if ((a * x) % n === 1 % n) return x; return null; };
const bigPow = (b, e, m) => Number((BigInt(b) ** BigInt(e)) % BigInt(m));
const brutePhi = n => { let c = 0; for (let k = 1; k <= n; k++) if (bruteGcd(k, n) === 1) c++; return c; };
const bruteOrder = (a, n) => { if (bruteGcd(a, n) !== 1) return null; let x = a % n; for (let k = 1; k <= n; k++) { if (x === 1 % n) return k; x = (x * a) % n; } return null; };
function primeList(n) { const out = []; for (let k = 2; k <= n; k++) { let p = true; for (let d = 2; d < k; d++) if (k % d === 0) { p = false; break; } if (p) out.push(k); } return out; }

module.exports = async function run() {
  const s = new Suite('demo-number-theory');
  const m = await loadModule('demo-number-theory.html');
  const W = m.window, NT = W.NT;

  await checkStructure(s, m);
  checkQuestionBank(s, m, 1500);
  s.ok('engine is exposed', !!NT);

  /* gcd, Bézout, inverses */
  const bad = [];
  for (let a = 1; a <= 60; a++) for (let b = 1; b <= 60; b++) {
    const e = NT.egcd(a, b), g = bruteGcd(a, b);
    if (NT.gcd(a, b) !== g) bad.push(`gcd(${a},${b})`);
    if (e.g !== g || e.x * a + e.y * b !== g) bad.push(`egcd(${a},${b}) = ${e.g} = ${e.x}·a + ${e.y}·b`);
    if (e.rows.some(r => r.s * a + r.t * b !== r.r)) bad.push(`egcd(${a},${b}): a row breaks r = s·a + t·b`);
    if (b >= 2 && NT.inverse(a, b) !== bruteInv(a % b, b)) bad.push(`inverse(${a},${b}) = ${NT.inverse(a, b)}, brute ${bruteInv(a % b, b)}`);
  }
  s.is('gcd, Bézout coefficients and inverses agree with brute force for all a, b ≤ 60', bad.length, 0, bad.slice(0, 3).join(' | '));
  s.is('Fibonacci pair 89, 55 takes the most divisions', NT.egcd(89, 55).rows.length - 2, 9);
  s.same('egcd(240, 46)', [NT.egcd(240, 46).g, NT.egcd(240, 46).x, NT.egcd(240, 46).y], [2, -9, 47]);

  /* modpow */
  const pbad = [];
  let seed = 3;
  const rnd = k => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let t = 0; t < 400; t++) {
    const b = rnd(100000), e = rnd(5000), mm = 1 + rnd(1000000000);
    const r = NT.modpow(b, e, mm);
    if (r.result !== bigPow(b, e, mm)) pbad.push(`${b}^${e} mod ${mm}: ${r.result} vs ${bigPow(b, e, mm)}`);
    if (e > 0 && mm > 1) {
      const bits = e.toString(2);
      if (r.squarings !== bits.length - 1) pbad.push(`squarings for e=${e}`);
      if (r.mults !== bits.split('1').length - 2) pbad.push(`multiplies for e=${e}`);
    }
  }
  s.is('square-and-multiply agrees with BigInt on 400 random cases, with the predicted operation counts', pbad.length, 0, pbad.slice(0, 3).join(' | '));
  s.is('7^560 mod 561 = 1 (561 is a Carmichael number)', NT.modpow(7, 560, 561).result, 1);
  s.is('x^0 = 1', NT.modpow(5, 0, 7).result, 1);
  s.is('mod 1 is 0', NT.modpow(5, 3, 1).result, 0);

  /* primes, φ, orders */
  const primes = primeList(400);
  s.same('sieve(400) matches trial division', Array.from(NT.sieve(400).primes), primes);
  s.ok('isPrime matches trial division up to 400', primes.length === Array.from({ length: 401 }, (_, i) => i).filter(NT.isPrime).length && primes.every(NT.isPrime));
  s.same('sieve rounds are exactly the primes ≤ √400', Array.from(NT.sieve(400).rounds).map(r => r.p), [2, 3, 5, 7, 11, 13, 17, 19]);
  const fbad = [];
  for (let n = 1; n <= 300; n++) {
    if (NT.phi(n) !== brutePhi(n)) fbad.push(`phi(${n})`);
    const prod = NT.factor(n).reduce((x, [p, k]) => x * p ** k, 1);
    if (prod !== n || NT.factor(n).some(([p]) => !primes.includes(p) && p <= 400)) fbad.push(`factor(${n})`);
  }
  for (let n = 2; n <= 40; n++) for (let a = 0; a < n; a++) {
    if (NT.order(a, n) !== bruteOrder(a, n)) fbad.push(`order(${a},${n})`);
    const o = NT.order(a, n);
    if (o !== null && NT.phi(n) % o !== 0) fbad.push(`order(${a},${n}) does not divide φ`);
  }
  s.is('φ, factorisation and orders agree with brute force', fbad.length, 0, fbad.slice(0, 3).join(' | '));

  /* orbits partition the clock correctly for bijections */
  const obad = [];
  for (let n = 2; n <= 30; n++) for (let a = 1; a < n; a++) {
    if (bruteGcd(a, n) !== 1) continue;
    const cyc = NT.orbits(n, x => (x * a) % n), flat = [].concat(...Array.from(cyc).map(c => Array.from(c))).sort((x, y) => x - y);
    if (JSON.stringify(flat) !== JSON.stringify(Array.from({ length: n }, (_, i) => i))) obad.push(`orbits(${n}, ×${a})`);
  }
  s.is('multiplying by a unit permutes the clock: the cycles cover every hour once', obad.length, 0, obad.slice(0, 3).join(' | '));

  /* CRT */
  const cbad = [];
  for (let m1 = 2; m1 <= 12; m1++) for (let m2 = 2; m2 <= 12; m2++) {
    if (bruteGcd(m1, m2) !== 1) { if (NT.crt(0, m1, 0, m2) !== null) cbad.push('non-coprime accepted'); continue; }
    for (let r1 = 0; r1 < m1; r1++) for (let r2 = 0; r2 < m2; r2++) {
      const x = NT.crt(r1, m1, r2, m2).x;
      if (x % m1 !== r1 || x % m2 !== r2 || x >= m1 * m2 || x < 0) cbad.push(`crt(${r1},${m1},${r2},${m2}) = ${x}`);
    }
  }
  s.is('CRT solutions satisfy both congruences', cbad.length, 0, cbad.slice(0, 3).join(' | '));

  /* RSA round trips */
  const rbad = [];
  const ps = primes.filter(p => p > 50);
  for (let t = 0; t < 300; t++) {
    const p = ps[rnd(ps.length)], q = ps[rnd(ps.length)];
    if (p === q) continue;
    const ph = (p - 1) * (q - 1);
    let e = 3 + 2 * rnd(200);
    while (bruteGcd(e, ph) !== 1) e += 2;
    const msg = rnd(p * q);
    const R = NT.rsa(p, q, e, msg);
    if (!R.ok) { rbad.push(`rejected valid ${p},${q},${e}: ${R.problems}`); continue; }
    if ((e * R.d) % ph !== 1) rbad.push(`e·d ≢ 1 for ${p},${q},${e}`);
    if (R.c !== bigPow(msg, e, p * q)) rbad.push('ciphertext wrong');
    if (R.back !== msg) rbad.push(`round trip failed for ${p},${q},${e},${msg}`);
  }
  s.is('300 random toy RSA keys: e·d ≡ 1, ciphertext matches BigInt, decryption recovers m', rbad.length, 0, rbad.slice(0, 3).join(' | '));
  s.ok('RSA rejects a composite p', !NT.rsa(91, 53, 17, 5).ok);
  s.ok('RSA rejects p = q', !NT.rsa(53, 53, 17, 5).ok);
  s.ok('RSA rejects e sharing a factor with φ', !NT.rsa(61, 53, 15, 5).ok);
  s.ok('RSA rejects m ≥ n', !NT.rsa(61, 53, 17, 3233).ok);
  s.is('classic small key: d for p=61, q=53, e=17', NT.rsa(61, 53, 17, 65).d, 2753);
  const big = NT.rsa(49999, 49993, 65537, 2499000000);
  s.ok('near the size limit RSA still round-trips exactly', big.ok && big.back === 2499000000, JSON.stringify(big.problems || big.back));

  /* tools through the page */
  const set = (id, v) => { m.doc.getElementById(id).value = v; };
  set('eu-a', '240'); set('eu-b', '46'); W.euclidTool();
  s.has('Euclid tool states Bézout', m.text('eu-output'), 'gcd(240, 46) = 2 = (-9)·240 + (47)·46');
  set('eu-a', '17'); set('eu-b', '120'); W.euclidTool();
  s.has('Euclid tool reads off an inverse', m.text('eu-output'), 'modulo 120');
  set('eu-a', '0'); W.euclidTool();
  s.has('Euclid tool rejects 0', m.html('eu-output'), 'tool-error');

  set('sv-n', '100'); W.sieveTool();
  s.has('sieve tool counts 25 primes below 100', m.text('sv-output'), '25primes up to 100');

  set('ck-n', '12'); set('ck-a', '6'); set('ck-op', 'mul'); W.clockTool();
  s.has('clock: 6 has no inverse mod 12', m.text('ck-output'), 'is not a bijection');
  set('ck-a', '5'); W.clockTool();
  s.has('clock: 5 is its own inverse mod 12', m.text('ck-output'), '5⁻¹ = 5');
  set('ck-n', '13'); set('ck-a', '2'); set('ck-op', 'pow'); W.clockTool();
  s.has('clock: 2 generates the units mod 13', m.text('ck-output'), 'generator');

  set('me-b', '7'); set('me-e', '560'); set('me-m', '561'); W.modexpTool();
  s.has('square-and-multiply tool: 7^560 mod 561 = 1', m.text('me-output'), '17^560 mod 561');

  set('rs-p', '61'); set('rs-q', '53'); set('rs-e', '17'); set('rs-m', '1234'); W.rsaTool();
  s.has('RSA tool finds d = 2753', m.text('rs-output'), 'd = 2,753');
  s.has('RSA tool round-trips', m.text('rs-output'), 'Decryption recovers the message');
  set('rs-p', '91'); W.rsaTool();
  s.has('RSA tool explains a composite p', m.text('rs-output'), 'p = 91 is not prime (7·13)');

  return s;
};
