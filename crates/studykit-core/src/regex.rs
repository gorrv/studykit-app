//! Basic regular expressions and Brzozowski derivatives.
//!
//! Mirrors the studykit engines `re-core.js` (AST, parser, printer) and `re-deriv.js`
//! (nullable, der, the seven simplification rules, ders, matcher).
//!
//! ```text
//! r ::= 0 | 1 | c | r + r | r · r | r*
//! ```
//!
//! Input syntax (same as the notes and the JS `reParse`): whitespace is ignored; `0` is
//! ZERO, `1` is ONE, any other ASCII letter or digit `2`–`9` is a character; `+` is
//! alternation; `·`, `.` or plain juxtaposition is sequence; `*` is postfix star;
//! parentheses group. `+` and sequence are left-associative, star binds tightest.

use std::fmt;

/// A basic regular expression.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Re {
    Zero,
    One,
    Char(char),
    Alt(Box<Re>, Box<Re>),
    Seq(Box<Re>, Box<Re>),
    Star(Box<Re>),
}

impl Re {
    pub fn alt(a: Re, b: Re) -> Re {
        Re::Alt(Box::new(a), Box::new(b))
    }

    pub fn seq(a: Re, b: Re) -> Re {
        Re::Seq(Box::new(a), Box::new(b))
    }

    pub fn star(a: Re) -> Re {
        Re::Star(Box::new(a))
    }

    /// Number of nodes in the tree.
    pub fn size(&self) -> usize {
        match self {
            Re::Zero | Re::One | Re::Char(_) => 1,
            Re::Alt(a, b) | Re::Seq(a, b) => 1 + a.size() + b.size(),
            Re::Star(a) => 1 + a.size(),
        }
    }
}

fn prec(r: &Re) -> u8 {
    match r {
        Re::Alt(_, _) => 1,
        Re::Seq(_, _) => 2,
        Re::Star(_) => 3,
        _ => 4,
    }
}

fn print_into(r: &Re, ctx: u8, out: &mut String) {
    let paren = prec(r) < ctx;
    if paren {
        out.push('(');
    }
    match r {
        Re::Zero => out.push('0'),
        Re::One => out.push('1'),
        Re::Char(c) => out.push(*c),
        Re::Alt(a, b) => {
            print_into(a, 1, out);
            out.push_str(" + ");
            print_into(b, 1, out);
        }
        Re::Seq(a, b) => {
            print_into(a, 2, out);
            out.push('·');
            print_into(b, 2, out);
        }
        Re::Star(a) => {
            print_into(a, 3, out);
            out.push('*');
        }
    }
    if paren {
        out.push(')');
    }
}

/// Prints with only the parentheses that are needed, exactly like the JS `rePrint`
/// (`a + b`, `a·b`, `a*`).
impl fmt::Display for Re {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let mut s = String::new();
        print_into(self, 0, &mut s);
        f.write_str(&s)
    }
}

/* ------------------------------------------------------------------ parser */

struct Parser {
    s: Vec<char>,
    i: usize,
}

impl Parser {
    fn peek(&self) -> Option<char> {
        self.s.get(self.i).copied()
    }

    fn fail(&self, msg: &str) -> String {
        if self.i < self.s.len() {
            let rest: String = self.s[self.i..].iter().collect();
            format!("{} at \"{}\"", msg, rest)
        } else {
            format!("{} at the end", msg)
        }
    }

    fn parse_alt(&mut self) -> Result<Re, String> {
        let mut r = self.parse_seq()?;
        while self.peek() == Some('+') {
            self.i += 1;
            let rhs = self.parse_seq()?;
            r = Re::alt(r, rhs);
        }
        Ok(r)
    }

    fn parse_seq(&mut self) -> Result<Re, String> {
        let mut r = self.parse_post()?;
        loop {
            match self.peek() {
                Some('·') | Some('.') => {
                    self.i += 1;
                    let rhs = self.parse_post()?;
                    r = Re::seq(r, rhs);
                }
                Some(c) if c == '(' || c.is_ascii_alphanumeric() => {
                    let rhs = self.parse_post()?;
                    r = Re::seq(r, rhs);
                }
                _ => return Ok(r),
            }
        }
    }

    fn parse_post(&mut self) -> Result<Re, String> {
        let mut r = self.parse_atom()?;
        while self.peek() == Some('*') {
            self.i += 1;
            r = Re::star(r);
        }
        Ok(r)
    }

    fn parse_atom(&mut self) -> Result<Re, String> {
        match self.peek() {
            Some('(') => {
                self.i += 1;
                let r = self.parse_alt()?;
                if self.peek() != Some(')') {
                    return Err(self.fail("expected )"));
                }
                self.i += 1;
                Ok(r)
            }
            Some('0') => {
                self.i += 1;
                Ok(Re::Zero)
            }
            Some('1') => {
                self.i += 1;
                Ok(Re::One)
            }
            Some(c) if c.is_ascii_alphanumeric() => {
                self.i += 1;
                Ok(Re::Char(c))
            }
            _ => Err(self.fail("expected a character, 0, 1 or (")),
        }
    }
}

/// Parse the notes' notation into a tree.
pub fn parse(src: &str) -> Result<Re, String> {
    let s: Vec<char> = src.chars().filter(|c| !c.is_whitespace()).collect();
    if s.is_empty() {
        return Err("empty input".to_string());
    }
    let mut p = Parser { s, i: 0 };
    let r = p.parse_alt()?;
    if p.i < p.s.len() {
        return Err(p.fail("unexpected"));
    }
    Ok(r)
}

/* ------------------------------------------------------------------ derivatives */

/// Does `r` match the empty string?
pub fn nullable(r: &Re) -> bool {
    match r {
        Re::Zero => false,
        Re::One => true,
        Re::Char(_) => false,
        Re::Alt(a, b) => nullable(a) || nullable(b),
        Re::Seq(a, b) => nullable(a) && nullable(b),
        Re::Star(_) => true,
    }
}

/// The Brzozowski derivative of `r` with respect to `c`.
pub fn der(c: char, r: &Re) -> Re {
    match r {
        Re::Zero => Re::Zero,
        Re::One => Re::Zero,
        Re::Char(d) => {
            if *d == c {
                Re::One
            } else {
                Re::Zero
            }
        }
        Re::Alt(a, b) => Re::alt(der(c, a), der(c, b)),
        Re::Seq(a, b) => {
            let left = Re::seq(der(c, a), (**b).clone());
            if nullable(a) {
                Re::alt(left, der(c, b))
            } else {
                left
            }
        }
        Re::Star(a) => Re::seq(der(c, a), r.clone()),
    }
}

/// The seven simplification rules, applied bottom-up; nothing under a star is touched.
///
/// `r + 0 ⇒ r`, `0 + r ⇒ r`, `r·1 ⇒ r`, `1·r ⇒ r`, `r·0 ⇒ 0`, `0·r ⇒ 0`, `r + r ⇒ r`.
pub fn simp(r: &Re) -> Re {
    match r {
        Re::Alt(a, b) => {
            let a2 = simp(a);
            let b2 = simp(b);
            if a2 == Re::Zero {
                b2
            } else if b2 == Re::Zero {
                a2
            } else if a2 == b2 {
                a2
            } else {
                Re::alt(a2, b2)
            }
        }
        Re::Seq(a, b) => {
            let x = simp(a);
            let y = simp(b);
            if x == Re::Zero || y == Re::Zero {
                Re::Zero
            } else if x == Re::One {
                y
            } else if y == Re::One {
                x
            } else {
                Re::seq(x, y)
            }
        }
        _ => r.clone(),
    }
}

/// Derivative by a whole string, simplifying after each step if `simplify`.
pub fn ders(s: &str, r: &Re, simplify: bool) -> Re {
    let mut cur = r.clone();
    for c in s.chars() {
        let d = der(c, &cur);
        cur = if simplify { simp(&d) } else { d };
    }
    cur
}

/// The derivative matcher (with simplification): `s ∈ L(r)`?
pub fn matches(r: &Re, s: &str) -> bool {
    nullable(&ders(s, r, true))
}

/// Same as [`matches`] with a choice of simplifying.
pub fn matcher(r: &Re, s: &str, simplify: bool) -> bool {
    nullable(&ders(s, r, simplify))
}

/// One step of a traced run: the character consumed and the (simplified) derivative.
#[derive(Clone, Debug, PartialEq)]
pub struct TraceStep {
    pub ch: Option<char>,
    pub raw: String,
    pub re: String,
    pub size: usize,
}

/// Every intermediate expression of a run, for showing it step by step.
pub fn trace(r: &Re, s: &str, simplify: bool) -> Vec<TraceStep> {
    let mut out: Vec<TraceStep> = Vec::new();
    out.push(TraceStep { ch: None, raw: r.to_string(), re: r.to_string(), size: r.size() });
    let mut cur = r.clone();
    for c in s.chars() {
        let raw = der(c, &cur);
        cur = if simplify { simp(&raw) } else { raw.clone() };
        out.push(TraceStep { ch: Some(c), raw: raw.to_string(), re: cur.to_string(), size: cur.size() });
    }
    out
}

/// Parse and match in one go.
pub fn parse_and_match(src: &str, s: &str) -> Result<bool, String> {
    let r = parse(src)?;
    Ok(matches(&r, s))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> Re {
        parse(s).unwrap()
    }

    #[test]
    fn parse_and_print() {
        assert_eq!(p("a").to_string(), "a");
        assert_eq!(p("ab").to_string(), "a·b");
        assert_eq!(p("a.b").to_string(), "a·b");
        assert_eq!(p("a·b").to_string(), "a·b");
        assert_eq!(p("a + b c").to_string(), "a + b·c");
        assert_eq!(p("(a + b)*").to_string(), "(a + b)*");
        assert_eq!(p("(a*)*b").to_string(), "a**·b");
        assert_eq!(p("(0 + a)·(1·b)").to_string(), "(0 + a)·1·b");
        assert_eq!(p("0"), Re::Zero);
        assert_eq!(p("1"), Re::One);
        assert_eq!(p("abc"), Re::seq(Re::seq(Re::Char('a'), Re::Char('b')), Re::Char('c')));
        assert_eq!(p("a+b+c"), Re::alt(Re::alt(Re::Char('a'), Re::Char('b')), Re::Char('c')));
    }

    #[test]
    fn parse_errors() {
        for bad in ["", "(", "a +", "(a", "a)", "*", "+a", "a**)", "a~"] {
            assert!(parse(bad).is_err(), "{:?} should not parse", bad);
        }
    }

    #[test]
    fn nullable_basics() {
        assert!(!nullable(&p("0")));
        assert!(nullable(&p("1")));
        assert!(nullable(&p("a*")));
        assert!(!nullable(&p("a*b")));
        assert!(nullable(&p("a + 1")));
    }

    #[test]
    fn derivatives() {
        let r = p("(a + b)*·b");
        assert_eq!(simp(&der('a', &r)).to_string(), "(a + b)*·b");
        assert_eq!(simp(&der('b', &r)).to_string(), "(a + b)*·b + 1");
        assert_eq!(simp(&der('a', &p("(ab)*"))).to_string(), "b·(a·b)*");
    }

    #[test]
    fn simp_rules() {
        assert_eq!(simp(&p("a + 0")), p("a"));
        assert_eq!(simp(&p("0 + a")), p("a"));
        assert_eq!(simp(&p("a·1")), p("a"));
        assert_eq!(simp(&p("1·a")), p("a"));
        assert_eq!(simp(&p("a·0")), Re::Zero);
        assert_eq!(simp(&p("0·a")), Re::Zero);
        assert_eq!(simp(&p("a + a")), p("a"));
        // nothing under a star
        assert_eq!(simp(&p("(a + 0)*")), p("(a + 0)*"));
    }

    #[test]
    fn matching() {
        let r = p("(a + ba)·(a + ba)*");
        assert!(matches(&r, "a"));
        assert!(matches(&r, "baa"));
        assert!(!matches(&r, "bb"));
        assert!(!matches(&r, ""));
        let even = p("(aa)*");
        for n in 0..10 {
            let s: String = std::iter::repeat('a').take(n).collect();
            assert_eq!(matches(&even, &s), n % 2 == 0);
            assert_eq!(matcher(&even, &s, false), n % 2 == 0);
        }
        assert_eq!(parse_and_match("a*b", "aaab"), Ok(true));
        assert!(parse_and_match("(", "a").is_err());
    }

    #[test]
    fn evil_regex_stays_small_with_simp() {
        // (a*)*·b against a^n: simplification keeps the derivative bounded
        let r = p("(a*)*·b");
        let s: String = std::iter::repeat('a').take(40).collect();
        let t = trace(&r, &s, true);
        assert_eq!(t.len(), 41);
        assert!(t.iter().all(|st| st.size < 40));
        assert!(!matches(&r, &s));
    }
}
