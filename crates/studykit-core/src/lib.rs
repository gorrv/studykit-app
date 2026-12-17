//! StudyKit core: pure, dependency-free algorithms shared by the desktop app.
//!
//! * [`srs`] — the SM-2 spaced-repetition variant used for review scheduling
//!   (mirrors `src/core/srs.ts` number for number).
//! * [`numtheory`] — gcd, extended Euclid, modular powers and inverses, Euler's
//!   totient, multiplicative order, CRT and a deterministic primality test.
//! * [`regex`] — basic regular expressions with Brzozowski derivatives
//!   (mirrors the studykit `re-core.js` / `re-deriv.js` engines).

pub mod numtheory;
pub mod regex;
pub mod srs;

/// Crate version, from Cargo.
pub fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    #[test]
    fn version_is_set() {
        assert!(!super::version().is_empty());
    }
}
