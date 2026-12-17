//! Number theory for the cryptography module: gcd, extended Euclid, modular
//! exponentiation and inverses, Euler's totient, multiplicative order, the Chinese
//! remainder theorem and a deterministic Miller–Rabin test for `u64`.
//!
//! All arithmetic is overflow-free: products of two residues are taken in `u128`,
//! Bezout coefficients in `i128`.
//!
//! Conventions follow the studykit JS engine (`t6-numbertheory.js`) wherever the two
//! overlap, so that the parity fixtures agree:
//! * `mod_pow(a, e, 1) == 0`, and `mod_pow(a, 0, n) == 1` for `n > 1`;
//! * `mod_inv(a, 1) == Some(0)`;
//! * `order(a, n)` is `None` when `gcd(a, n) != 1` and for `n < 2`;
//! * `crt` needs coprime moduli and returns the least non-negative solution.
//!
//! Degenerate moduli that JS never sees (`n == 0`) return `0` / `None` rather than panic.

/// Greatest common divisor; `gcd(0, 0) == 0`.
pub fn gcd(a: u64, b: u64) -> u64 {
    let mut a = a;
    let mut b = b;
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}

/// Extended Euclid: returns `(g, x, y)` with `g = gcd(|a|, |b|) >= 0` and `x*a + y*b == g`.
pub fn egcd(a: i128, b: i128) -> (i128, i128, i128) {
    let (mut old_r, mut r) = (a, b);
    let (mut old_s, mut s) = (1i128, 0i128);
    let (mut old_t, mut t) = (0i128, 1i128);
    while r != 0 {
        let q = old_r / r;
        let nr = old_r - q * r;
        old_r = r;
        r = nr;
        let ns = old_s - q * s;
        old_s = s;
        s = ns;
        let nt = old_t - q * t;
        old_t = t;
        t = nt;
    }
    if old_r < 0 {
        (-old_r, -old_s, -old_t)
    } else {
        (old_r, old_s, old_t)
    }
}

/// `a * b mod n` without overflow. `n` must be non-zero.
pub fn mul_mod(a: u64, b: u64, n: u64) -> u64 {
    ((a as u128 * b as u128) % n as u128) as u64
}

/// `a^e mod n` by square and multiply. `n == 0` or `n == 1` gives 0.
pub fn mod_pow(a: u64, e: u64, n: u64) -> u64 {
    if n <= 1 {
        return 0;
    }
    let mut base = a % n;
    let mut e = e;
    let mut result: u64 = 1;
    while e > 0 {
        if e & 1 == 1 {
            result = mul_mod(result, base, n);
        }
        base = mul_mod(base, base, n);
        e >>= 1;
    }
    result
}

/// Least non-negative residue of a signed value.
pub fn modulo(a: i64, n: u64) -> u64 {
    if n == 0 {
        return 0;
    }
    (a as i128).rem_euclid(n as i128) as u64
}

/// The inverse of `a` modulo `n`, in `0..n`, if `gcd(a, n) == 1`. `a` may be negative.
pub fn mod_inv(a: i64, n: u64) -> Option<u64> {
    if n == 0 {
        return None;
    }
    inv_u64(modulo(a, n), n)
}

/// The inverse of an unsigned `a` modulo `n` (`n > 0`), if it exists.
fn inv_u64(a: u64, n: u64) -> Option<u64> {
    if n == 0 {
        return None;
    }
    let (g, x, _) = egcd((a % n) as i128, n as i128);
    if g != 1 {
        return None;
    }
    Some(x.rem_euclid(n as i128) as u64)
}

/// Prime factorisation by trial division: `[(p, k), ...]` with `p` increasing.
/// `factor(0)` and `factor(1)` are empty.
pub fn factor(n: u64) -> Vec<(u64, u32)> {
    let mut out: Vec<(u64, u32)> = Vec::new();
    if n < 2 {
        return out;
    }
    let mut m = n;
    let mut d: u64 = 2;
    while d <= m / d {
        if m % d == 0 {
            let mut k: u32 = 0;
            while m % d == 0 {
                m /= d;
                k += 1;
            }
            out.push((d, k));
        }
        d += if d == 2 { 1 } else { 2 };
    }
    if m > 1 {
        out.push((m, 1));
    }
    out
}

/// Euler's totient, from the factorisation. `phi(0) == 0`, `phi(1) == 1`.
pub fn phi(n: u64) -> u64 {
    if n == 0 {
        return 0;
    }
    let mut result = n;
    for (p, _) in factor(n) {
        result = result / p * (p - 1);
    }
    result
}

/// Multiplicative order of `a` modulo `n`: the least `k >= 1` with `a^k ≡ 1 (mod n)`.
/// `None` when `gcd(a, n) != 1` or `n < 2`.
pub fn order(a: u64, n: u64) -> Option<u64> {
    if n < 2 {
        return None;
    }
    let a = a % n;
    if gcd(a, n) != 1 {
        return None;
    }
    // The order divides phi(n): strip prime factors from phi while a^(t/p) is still 1.
    let mut t = phi(n);
    for (p, _) in factor(t) {
        while t % p == 0 && mod_pow(a, t / p, n) == 1 {
            t /= p;
        }
    }
    Some(t)
}

/// Chinese remainder theorem for two coprime moduli: the unique `x` in `0..m*n` with
/// `x ≡ a (mod m)` and `x ≡ b (mod n)`, returned as `(x, m*n)`.
/// `None` if `gcd(m, n) != 1`, a modulus is 0, or `m*n` does not fit in `u64`.
pub fn crt(a: i64, m: u64, b: i64, n: u64) -> Option<(u64, u64)> {
    if m == 0 || n == 0 {
        return None;
    }
    if gcd(m, n) != 1 {
        return None;
    }
    let mn = m.checked_mul(n)?;
    let ar = modulo(a, m);
    let br = modulo(b, n);
    // x = ar + m*k where k = (br - ar) * m^{-1} (mod n)
    let inv_m = inv_u64(m % n, n)?;
    let ar_mod_n = ar % n;
    let diff = if br >= ar_mod_n { br - ar_mod_n } else { n - (ar_mod_n - br) };
    let k = mul_mod(diff % n, inv_m, n);
    // ar < m and k < n, so ar + m*k < m*n <= u64::MAX
    Some((ar + m * k, mn))
}

/// Deterministic Miller–Rabin for every `u64`.
pub fn is_prime(n: u64) -> bool {
    if n < 2 {
        return false;
    }
    let small: [u64; 12] = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    for &p in small.iter() {
        if n % p == 0 {
            return n == p;
        }
    }
    let mut d = n - 1;
    let mut s: u32 = 0;
    while d % 2 == 0 {
        d /= 2;
        s += 1;
    }
    'witness: for &a in small.iter() {
        let mut x = mod_pow(a, d, n);
        if x == 1 || x == n - 1 {
            continue;
        }
        let mut i = 1;
        while i < s {
            x = mul_mod(x, x, n);
            if x == n - 1 {
                continue 'witness;
            }
            i += 1;
        }
        return false;
    }
    true
}

/// Divisors of `n` in increasing order (`divisors(0)` is empty).
pub fn divisors(n: u64) -> Vec<u64> {
    let mut low: Vec<u64> = Vec::new();
    let mut high: Vec<u64> = Vec::new();
    if n == 0 {
        return low;
    }
    let mut d: u64 = 1;
    while d <= n / d {
        if n % d == 0 {
            low.push(d);
            if d != n / d {
                high.push(n / d);
            }
        }
        d += 1;
    }
    high.reverse();
    low.extend(high);
    low
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order_search(a: u64, n: u64) -> Option<u64> {
        if n < 2 || gcd(a % n, n) != 1 {
            return None;
        }
        let mut x = a % n;
        let mut k = 1;
        while x != 1 {
            x = x * (a % n) % n;
            k += 1;
        }
        Some(k)
    }

    #[test]
    fn gcd_examples() {
        assert_eq!(gcd(60, 14), 2);
        assert_eq!(gcd(150, 18), 6);
        assert_eq!(gcd(1071, 462), 21);
        assert_eq!(gcd(0, 0), 0);
        assert_eq!(gcd(0, 7), 7);
        assert_eq!(gcd(7, 0), 7);
    }

    #[test]
    fn egcd_bezout() {
        for a in -30i128..=30 {
            for b in -30i128..=30 {
                let (g, x, y) = egcd(a, b);
                assert!(g >= 0);
                assert_eq!(x * a + y * b, g, "egcd({}, {})", a, b);
                assert_eq!(g as u64, gcd(a.unsigned_abs() as u64, b.unsigned_abs() as u64));
            }
        }
        let a: i128 = 1_000_000_007 * 998_244_353;
        let b: i128 = 999_999_937 * 3;
        let (g, x, y) = egcd(a, b);
        assert_eq!(x * a + y * b, g);
        assert_eq!(g, 1);
    }

    #[test]
    fn mod_pow_examples() {
        assert_eq!(mod_pow(139, 2915, 17), 3u64.pow(2915 % 16) % 17);
        assert_eq!(mod_pow(3, 115, 85), mod_pow(3, 115 % 16, 85));
        assert_eq!(mod_pow(5, 0, 7), 1);
        assert_eq!(mod_pow(5, 3, 1), 0);
        assert_eq!(mod_pow(2, 10, 1000), 24);
        // Fermat with a 64-bit prime, exercising the u128 path
        let p: u64 = 18_446_744_073_709_551_557; // largest prime below 2^64
        assert_eq!(mod_pow(123_456_789, p - 1, p), 1);
    }

    #[test]
    fn mod_inv_examples() {
        assert_eq!(mod_inv(3, 7), Some(5));
        assert_eq!(mod_inv(-3, 7), Some(2));
        assert_eq!(mod_inv(6, 9), None);
        assert_eq!(mod_inv(0, 1), Some(0));
        assert_eq!(mod_inv(4, 0), None);
        for n in 2u64..60 {
            for a in 0..n {
                match mod_inv(a as i64, n) {
                    Some(x) => assert_eq!(a * x % n, 1),
                    None => assert_ne!(gcd(a, n), 1),
                }
            }
        }
    }

    #[test]
    fn phi_table() {
        let want = [1u64, 1, 2, 2, 4, 2, 6, 4, 6, 4, 10, 4, 12, 6, 8];
        for (i, w) in want.iter().enumerate() {
            assert_eq!(phi(i as u64 + 1), *w, "phi({})", i + 1);
        }
        assert_eq!(phi(0), 0);
        assert_eq!(phi(85), 64);
        assert_eq!(phi(55), 40);
        for n in 1u64..300 {
            let count = (0..n).filter(|&i| gcd(i, n) == 1).count() as u64;
            assert_eq!(phi(n), count, "phi({})", n);
        }
    }

    #[test]
    fn order_examples() {
        assert_eq!(order(3, 85), Some(16));
        assert_eq!(order(2, 7), Some(3));
        assert_eq!(order(3, 7), Some(6));
        assert_eq!(order(5, 10), None);
        assert_eq!(order(1, 1), None);
        for n in 2u64..120 {
            for a in 0..n {
                assert_eq!(order(a, n), order_search(a, n), "order({}, {})", a, n);
            }
        }
    }

    #[test]
    fn crt_examples() {
        assert_eq!(crt(1, 5, 2, 7), Some((16, 35)));
        assert_eq!(crt(2, 5, 8, 11), Some((52, 55)));
        assert_eq!(crt(1, 7, 6, 13), Some((71, 91)));
        assert_eq!(crt(1, 4, 1, 6), None);
        assert_eq!(crt(-1, 5, -1, 7), Some((34, 35)));
        for m in 1u64..15 {
            for n in 1u64..15 {
                for a in 0..m {
                    for b in 0..n {
                        match crt(a as i64, m, b as i64, n) {
                            Some((x, mn)) => {
                                assert_eq!(mn, m * n);
                                assert!(x < mn);
                                assert_eq!(x % m, a);
                                assert_eq!(x % n, b);
                            }
                            None => assert_ne!(gcd(m, n), 1),
                        }
                    }
                }
            }
        }
        // large coprime moduli near the u64 limit
        let m: u64 = 4_294_967_291; // prime < 2^32
        let n: u64 = 4_294_967_279; // prime < 2^32
        let (x, mn) = crt(12345, m, 67890, n).unwrap();
        assert_eq!(mn, m * n);
        assert_eq!(x % m, 12345);
        assert_eq!(x % n, 67890);
        assert_eq!(crt(1, u64::MAX, 1, 2), None); // gcd = 1 but m*n overflows
    }

    #[test]
    fn primes() {
        let small: Vec<u64> = (0..60).filter(|&n| is_prime(n)).collect();
        assert_eq!(small, vec![2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59]);
        for n in 0u64..5000 {
            let trial = n >= 2 && (2..n).take_while(|d| d * d <= n).all(|d| n % d != 0);
            assert_eq!(is_prime(n), trial, "is_prime({})", n);
        }
        assert!(is_prime(2_147_483_647));
        assert!(is_prime(18_446_744_073_709_551_557));
        assert!(!is_prime(18_446_744_073_709_551_615));
        assert!(!is_prime(3_215_031_751)); // strong pseudoprime to bases 2, 3, 5, 7
        assert!(!is_prime(4_294_967_297)); // 641 * 6700417
    }

    #[test]
    fn factor_and_divisors() {
        assert_eq!(factor(360), vec![(2, 3), (3, 2), (5, 1)]);
        assert_eq!(factor(97), vec![(97, 1)]);
        assert!(factor(1).is_empty());
        assert_eq!(divisors(12), vec![1, 2, 3, 4, 6, 12]);
        assert_eq!(divisors(16), vec![1, 2, 4, 8, 16]);
    }
}
