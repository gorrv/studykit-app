//! Parity tests: the Rust core against fixtures generated from the JavaScript engines.
//!
//! * `tests/fixtures/numtheory.json`, `tests/fixtures/regex.json` — `node scripts/gen-fixtures.mjs`
//!   (from the original studykit engines `t6-numbertheory.js`, `re-core.js`, `re-deriv.js`).
//! * `tests/fixtures/srs.json` — written from `src/core/srs.ts`; the test is skipped when absent.

use serde_json::Value;
use std::fs;
use std::path::PathBuf;

use studykit_core::{numtheory, regex, srs};

fn fixture(name: &str) -> Option<Value> {
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    path.push("..");
    path.push("..");
    path.push("tests");
    path.push("fixtures");
    path.push(name);
    match fs::read_to_string(&path) {
        Ok(text) => Some(serde_json::from_str(&text).expect("fixture is valid JSON")),
        Err(_) => {
            eprintln!("skipping: {} not found (run `npm run fixtures`)", path.display());
            None
        }
    }
}

fn rows<'a>(v: &'a Value, key: &str) -> &'a Vec<Value> {
    v.get(key)
        .and_then(|x| x.as_array())
        .unwrap_or_else(|| panic!("fixture field {} missing", key))
}

fn int(v: &Value) -> u64 {
    v.as_u64().unwrap_or_else(|| panic!("expected a non-negative integer, got {}", v))
}

fn opt_int(v: &Value) -> Option<u64> {
    if v.is_null() {
        None
    } else {
        Some(int(v))
    }
}

#[test]
fn numtheory_matches_js() {
    let fx = match fixture("numtheory.json") {
        Some(v) => v,
        None => return,
    };
    let mut checked = 0usize;

    for r in rows(&fx, "gcd") {
        let (a, b, g) = (int(&r[0]), int(&r[1]), int(&r[2]));
        assert_eq!(numtheory::gcd(a, b), g, "gcd({}, {})", a, b);
        let (g2, x, y) = numtheory::egcd(a as i128, b as i128);
        assert_eq!(g2 as u64, g, "egcd({}, {}).g", a, b);
        assert_eq!(x * a as i128 + y * b as i128, g2, "egcd({}, {}) bezout", a, b);
        checked += 1;
    }
    for r in rows(&fx, "modPow") {
        let (a, e, n, want) = (int(&r[0]), int(&r[1]), int(&r[2]), int(&r[3]));
        assert_eq!(numtheory::mod_pow(a, e, n), want, "mod_pow({}, {}, {})", a, e, n);
        checked += 1;
    }
    for r in rows(&fx, "inverse") {
        let (a, n, want) = (int(&r[0]), int(&r[1]), opt_int(&r[2]));
        assert_eq!(numtheory::mod_inv(a as i64, n), want, "mod_inv({}, {})", a, n);
        checked += 1;
    }
    for r in rows(&fx, "phi") {
        let (n, want) = (int(&r[0]), int(&r[1]));
        assert_eq!(numtheory::phi(n), want, "phi({})", n);
        checked += 1;
    }
    for r in rows(&fx, "order") {
        let (a, n, want) = (int(&r[0]), int(&r[1]), opt_int(&r[2]));
        assert_eq!(numtheory::order(a, n), want, "order({}, {})", a, n);
        checked += 1;
    }
    for r in rows(&fx, "crt") {
        let (a, p, b, q, want) = (int(&r[0]), int(&r[1]), int(&r[2]), int(&r[3]), opt_int(&r[4]));
        let got = numtheory::crt(a as i64, p, b as i64, q).map(|(x, _)| x);
        assert_eq!(got, want, "crt({}, {}, {}, {})", a, p, b, q);
        checked += 1;
    }
    for r in rows(&fx, "isPrime") {
        let n = int(&r[0]);
        let want = r[1].as_bool().expect("bool");
        assert_eq!(numtheory::is_prime(n), want, "is_prime({})", n);
        checked += 1;
    }
    assert!(checked > 1000, "only {} number theory cases", checked);
    eprintln!("numtheory parity: {} cases", checked);
}

#[test]
fn regex_matches_js() {
    let fx = match fixture("regex.json") {
        Some(v) => v,
        None => return,
    };
    let strings: Vec<String> = rows(&fx, "strings")
        .iter()
        .map(|s| s.as_str().expect("string").to_string())
        .collect();
    let mut checked = 0usize;

    for case in rows(&fx, "cases") {
        let src = case["re"].as_str().expect("re");
        let r = regex::parse(src).unwrap_or_else(|e| panic!("{:?} failed to parse: {}", src, e));
        assert_eq!(r.to_string(), case["printed"].as_str().expect("printed"), "print {:?}", src);
        assert_eq!(regex::nullable(&r), case["nullable"].as_bool().expect("nullable"), "nullable {:?}", src);

        if let Some(ders) = case["der"].as_object() {
            for (c, want) in ders {
                let ch = c.chars().next().expect("char");
                let got = regex::simp(&regex::der(ch, &r)).to_string();
                assert_eq!(got, want.as_str().expect("der string"), "simp(der {} ({}))", c, src);
                checked += 1;
            }
        }

        let bits: Vec<char> = case["matches"].as_str().expect("matches").chars().collect();
        assert_eq!(bits.len(), strings.len(), "matches length for {:?}", src);
        for (s, bit) in strings.iter().zip(bits.iter()) {
            assert_eq!(regex::matches(&r, s), *bit == '1', "{:?} on {:?}", src, s);
            checked += 1;
        }

        if let Some(ns) = case.get("matchesNoSimp").and_then(|v| v.as_str()) {
            let short: Vec<&String> = strings.iter().filter(|s| s.chars().count() <= 4).collect();
            let nbits: Vec<char> = ns.chars().collect();
            assert_eq!(nbits.len(), short.len());
            for (s, bit) in short.iter().zip(nbits.iter()) {
                assert_eq!(regex::matcher(&r, s, false), *bit == '1', "no-simp {:?} on {:?}", src, s);
                checked += 1;
            }
        }
    }

    if let Some(bad) = fx.get("parseErrors").and_then(|v| v.as_array()) {
        for case in bad {
            let src = case["re"].as_str().expect("re");
            let parses = case["parses"].as_bool().expect("parses");
            assert_eq!(regex::parse(src).is_ok(), parses, "parse {:?}", src);
            checked += 1;
        }
    }
    assert!(checked > 1000, "only {} regex cases", checked);
    eprintln!("regex parity: {} cases", checked);
}

/* ------------------------------------------------------------------ srs */

fn card_from(v: &Value) -> Option<srs::Card> {
    let o = v.as_object()?;
    Some(srs::Card {
        key: o.get("key").and_then(|x| x.as_str()).unwrap_or("").to_string(),
        ease: o.get("ease")?.as_f64()?,
        interval: o.get("interval")?.as_f64()?,
        reps: o.get("reps")?.as_u64()? as u32,
        lapses: o.get("lapses")?.as_u64()? as u32,
        due: o.get("due")?.as_f64()? as i64,
        last: match o.get("last") {
            None => None,
            Some(x) if x.is_null() => None,
            Some(x) => Some(x.as_f64()? as i64),
        },
    })
}

fn assert_card(got: &srs::Card, want: &srs::Card, ctx: &str) {
    assert_eq!(got.key, want.key, "{}: key", ctx);
    assert!((got.ease - want.ease).abs() < 1e-9, "{}: ease {} vs {}", ctx, got.ease, want.ease);
    assert!((got.interval - want.interval).abs() < 1e-9, "{}: interval {} vs {}", ctx, got.interval, want.interval);
    assert_eq!(got.reps, want.reps, "{}: reps", ctx);
    assert_eq!(got.lapses, want.lapses, "{}: lapses", ctx);
    assert_eq!(got.due, want.due, "{}: due", ctx);
    assert_eq!(got.last, want.last, "{}: last", ctx);
}

/// `tests/fixtures/srs.json` (written by `tests/core-srs-fixture.test.ts` from `src/core/srs.ts`):
///
/// ```text
/// { version, dayMs, note, cases: [ { name, start: Card, steps: [ { ok, now, expected: Card } ] } ] }
/// ```
///
/// Each step grades the previous step's result (the first grades `start`).
#[test]
fn srs_matches_ts() {
    let fx = match fixture("srs.json") {
        Some(v) => v,
        None => return,
    };
    assert_eq!(fx["dayMs"].as_i64(), Some(srs::DAY_MS), "dayMs");
    let mut checked = 0usize;

    for case in rows(&fx, "cases") {
        let name = case["name"].as_str().unwrap_or("?");
        let mut cur = card_from(&case["start"]).unwrap_or_else(|| panic!("case {}: bad start card", name));
        for (j, st) in rows(case, "steps").iter().enumerate() {
            let ok = st["ok"].as_bool().unwrap_or_else(|| panic!("case {} step {}: ok", name, j));
            let now = st["now"].as_f64().unwrap_or_else(|| panic!("case {} step {}: now", name, j)) as i64;
            let want = card_from(&st["expected"]).unwrap_or_else(|| panic!("case {} step {}: expected", name, j));
            let got = srs::grade(&cur, ok, now);
            assert_card(&got, &want, &format!("case {} step {}", name, j));
            cur = got;
            checked += 1;
        }
    }

    assert!(checked > 0, "srs.json has no steps");
    eprintln!("srs parity: {} steps", checked);
}
