//! SM-2 variant used by StudyKit for spaced repetition.
//!
//! The same algorithm lives in `src/core/srs.ts`; the two must agree number for number
//! (see RUST.md for the shared spec and `tests/fixtures/srs.json` for the parity cases).
//!
//! ```text
//! q      = 5 if ok else 2;  d = 5 - q
//! ease'  = round2(max(1.3, ease + (0.1 - d * (0.08 + d * 0.02))))   round2(x) = Math.round(x*100)/100
//!          (ok: +0.10, wrong: -0.32, floor 1.3)
//! ok:    reps' = reps + 1; lapses' = lapses
//!        interval' = 1 if reps' == 1, 6 if reps' == 2,
//!                    else min(MAX_INTERVAL, max(interval + 1, Math.round(interval * ease')))   (NEW ease)
//!        MAX_INTERVAL = 3650 days
//! wrong: reps' = 0; lapses' = lapses + 1; interval' = 1
//! due'   = now + interval' * 86_400_000;  last' = now
//! new card: ease 2.5, interval 0, reps 0, lapses 0, due = now, last = None
//! ```

/// Milliseconds in a day.
pub const DAY_MS: i64 = 86_400_000;
/// Ease of a fresh card.
pub const START_EASE: f64 = 2.5;
/// Ease never drops below this.
pub const MIN_EASE: f64 = 1.3;
/// Longest interval in days (mirrors `MAX_INTERVAL` in `src/core/srs.ts`).
pub const MAX_INTERVAL: f64 = 3650.0;

/// One scheduled item. `key` is `"<module>:<topicKey>"` in the app.
#[derive(Clone, Debug, PartialEq)]
pub struct Card {
    pub key: String,
    pub ease: f64,
    /// Days until the next review.
    pub interval: f64,
    pub reps: u32,
    pub lapses: u32,
    /// Epoch milliseconds.
    pub due: i64,
    /// Epoch milliseconds of the last grading, if any.
    pub last: Option<i64>,
}

/// A card that has never been reviewed; due immediately.
pub fn new_card(key: &str, now: i64) -> Card {
    Card {
        key: key.to_string(),
        ease: START_EASE,
        interval: 0.0,
        reps: 0,
        lapses: 0,
        due: now,
        last: None,
    }
}

/// JavaScript `Math.round`: halves round towards +infinity.
///
/// Implemented as `floor(x)` plus one if the fractional part is at least one half, which
/// (unlike `(x + 0.5).floor()`) is exact: `x - floor(x)` never rounds, so e.g.
/// `0.49999999999999994` gives `0` just like JS.
pub fn js_round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    let f = x.floor();
    if x - f >= 0.5 {
        f + 1.0
    } else {
        f
    }
}

/// `Math.round(x * 100) / 100`.
pub fn round2(x: f64) -> f64 {
    js_round(x * 100.0) / 100.0
}

/// Grade a card: `ok` = answered correctly. Returns the updated card.
pub fn grade(card: &Card, ok: bool, now: i64) -> Card {
    let q: f64 = if ok { 5.0 } else { 2.0 };
    let d = 5.0 - q;
    let raw = card.ease + (0.1 - d * (0.08 + d * 0.02));
    let ease = round2(if raw < MIN_EASE { MIN_EASE } else { raw });

    if !ok {
        return Card {
            key: card.key.clone(),
            ease,
            interval: 1.0,
            reps: 0,
            lapses: card.lapses.saturating_add(1),
            due: now + DAY_MS,
            last: Some(now),
        };
    }

    let reps = card.reps.saturating_add(1);
    let interval = if reps == 1 {
        1.0
    } else if reps == 2 {
        6.0
    } else {
        let grown = js_round(card.interval * ease);
        let bumped = card.interval + 1.0;
        let longer = if grown > bumped { grown } else { bumped };
        if longer > MAX_INTERVAL {
            MAX_INTERVAL
        } else {
            longer
        }
    };
    Card {
        key: card.key.clone(),
        ease,
        interval,
        reps,
        lapses: card.lapses,
        due: now + (interval * DAY_MS as f64) as i64,
        last: Some(now),
    }
}

/// Is the card due at `now`?
pub fn is_due(card: &Card, now: i64) -> bool {
    card.due <= now
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_700_000_000_000;

    #[test]
    fn new_card_defaults() {
        let c = new_card("crypto:rsa", T0);
        assert_eq!(c.key, "crypto:rsa");
        assert_eq!(c.ease, 2.5);
        assert_eq!(c.interval, 0.0);
        assert_eq!(c.reps, 0);
        assert_eq!(c.lapses, 0);
        assert_eq!(c.due, T0);
        assert_eq!(c.last, None);
        assert!(is_due(&c, T0));
    }

    #[test]
    fn correct_answers_follow_1_6_then_multiply() {
        let mut c = new_card("k", T0);
        c = grade(&c, true, T0);
        assert_eq!(c.reps, 1);
        assert_eq!(c.interval, 1.0);
        assert!((c.ease - 2.6).abs() < 1e-12);
        assert_eq!(c.due, T0 + DAY_MS);
        assert_eq!(c.last, Some(T0));

        c = grade(&c, true, T0);
        assert_eq!(c.reps, 2);
        assert_eq!(c.interval, 6.0);
        assert!((c.ease - 2.7).abs() < 1e-12);

        c = grade(&c, true, T0);
        assert_eq!(c.reps, 3);
        // ease is now 2.8; max(6 + 1, round(6 * 2.8)) = round(16.8) = 17
        assert!((c.ease - 2.8).abs() < 1e-12);
        assert_eq!(c.interval, 17.0);
        assert_eq!(c.due, T0 + 17 * DAY_MS);

        // interval never shrinks below interval + 1, even at the minimum ease
        let low = Card { key: "k".to_string(), ease: 1.3, interval: 1.0, reps: 5, lapses: 0, due: T0, last: None };
        let up = grade(&low, true, T0);
        assert_eq!(up.interval, 2.0);

        // ...and never exceeds MAX_INTERVAL
        let long = Card { key: "k".to_string(), ease: 2.5, interval: 3000.0, reps: 9, lapses: 0, due: T0, last: None };
        let capped = grade(&long, true, T0);
        assert_eq!(capped.interval, MAX_INTERVAL);
        assert_eq!(capped.due, T0 + 3650 * DAY_MS);
    }

    #[test]
    fn wrong_answer_resets_and_lowers_ease() {
        let mut c = new_card("k", T0);
        c = grade(&c, true, T0);
        c = grade(&c, true, T0);
        let before = c.ease;
        c = grade(&c, false, T0 + 5);
        assert_eq!(c.reps, 0);
        assert_eq!(c.interval, 1.0);
        assert_eq!(c.lapses, 1);
        // d = 3: 0.1 - 3 * (0.08 + 0.06) = -0.32, then rounded to 2 decimals
        assert!((c.ease - round2(before - 0.32)).abs() < 1e-12);
        assert!((c.ease - 2.38).abs() < 1e-12);
        assert_eq!(c.due, T0 + 5 + DAY_MS);
    }

    #[test]
    fn ease_has_a_floor() {
        let mut c = new_card("k", T0);
        for _ in 0..20 {
            c = grade(&c, false, T0);
        }
        assert_eq!(c.ease, MIN_EASE);
        assert_eq!(c.lapses, 20);
    }

    #[test]
    fn js_round_matches_math_round() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(2.49), 2.0);
        assert_eq!(js_round(16.2), 16.0);
        assert_eq!(js_round(-2.5), -2.0);
        assert_eq!(js_round(-2.6), -3.0);
        assert_eq!(js_round(0.49999999999999994), 0.0);
        assert_eq!(round2(2.375), 2.38);
        assert_eq!(round2(1.3), 1.3);
    }
}
