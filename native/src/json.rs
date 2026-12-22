//! JSON as Python's `json` reads and writes it.
//!
//! Hand-written because the helpers need three things together that the usual
//! crate doesn't give: halves of surrogate pairs kept in strings (one odd clip
//! would otherwise make the whole history unreadable), numbers kept exactly as
//! written, and strings borrowed from the input, so a 9 MB history isn't
//! copied to look at the first 2,000 characters of each entry.

use std::borrow::Cow;

/// Nesting deeper than this is refused, so a hostile file can't use up the
/// stack. Python gives up too, only later (at about 10,000).
const MAX_DEPTH: usize = 1000;
/// Python refuses to turn longer runs of digits into an int.
const MAX_INT_DIGITS: usize = 4300;

#[derive(Debug, Clone)]
pub enum Value<'a> {
    Null,
    Bool(bool),
    Number(&'a [u8]),
    String(Cow<'a, [u8]>),
    Array(Vec<Value<'a>>),
    Object(Vec<(Cow<'a, [u8]>, Value<'a>)>),
}

use Value::*;

impl<'a> Value<'a> {
    /// An object's value for `key`; the last one when it's there twice.
    pub fn get(&self, key: &str) -> Option<&Value<'a>> {
        match self {
            Object(items) => items.iter().rev().find(|(k, _)| **k == *key.as_bytes()).map(|(_, v)| v),
            _ => None,
        }
    }
    pub fn str(&self) -> Option<&[u8]> {
        if let String(s) = self { Some(s) } else { None }
    }
    pub fn array(&self) -> Option<&[Value<'a>]> {
        if let Array(a) = self { Some(a) } else { None }
    }
    pub fn is_object(&self) -> bool {
        matches!(self, Object(_))
    }
    /// A whole number that isn't negative.
    pub fn index(&self) -> Option<usize> {
        if let Number(n) = self { std::str::from_utf8(n).ok()?.parse().ok() } else { None }
    }
}

/// Equal as Python compares dicts: whatever the order of the keys.
impl PartialEq for Value<'_> {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Null, Null) => true,
            (Bool(a), Bool(b)) => a == b,
            (Number(a), Number(b)) => a == b,
            (String(a), String(b)) => a == b,
            (Array(a), Array(b)) => a == b,
            (Object(a), Object(b)) => {
                a.len() == b.len() && a.iter().all(|(k, v)| b.iter().any(|(l, w)| k == l && v == w))
            }
            _ => false,
        }
    }
}

struct Parser<'a> {
    s: &'a [u8],
    i: usize,
    strict: bool,
}

#[derive(Debug)]
pub struct Invalid;

/// What json.loads() accepts, which includes NaN and Infinity.
pub fn parse(s: &[u8]) -> Result<Value<'_>, Invalid> {
    whole(s, false)
}

/// Real JSON only: no NaN or Infinity, and numbers of any length.
pub fn parse_strict(s: &[u8]) -> Result<Value<'_>, Invalid> {
    whole(s, true)
}

fn whole(s: &[u8], strict: bool) -> Result<Value<'_>, Invalid> {
    let mut p = Parser { s, i: 0, strict };
    let v = p.value(0)?;
    p.space();
    if p.i == s.len() { Ok(v) } else { Err(Invalid) }
}

impl<'a> Parser<'a> {
    fn space(&mut self) {
        while let Some(b' ' | b'\t' | b'\n' | b'\r') = self.s.get(self.i) {
            self.i += 1;
        }
    }

    fn eat(&mut self, b: u8) -> bool {
        let hit = self.s.get(self.i) == Some(&b);
        self.i += hit as usize;
        hit
    }

    fn word(&mut self, w: &str) -> bool {
        let hit = self.s[self.i..].starts_with(w.as_bytes());
        if hit {
            self.i += w.len();
        }
        hit
    }

    fn value(&mut self, depth: usize) -> Result<Value<'a>, Invalid> {
        self.space();
        match self.s.get(self.i).ok_or(Invalid)? {
            b'"' => Ok(String(self.string()?)),
            b'{' | b'[' if depth >= MAX_DEPTH => Err(Invalid),
            b'[' => {
                self.i += 1;
                let mut out = Vec::new();
                self.space();
                if self.eat(b']') {
                    return Ok(Array(out));
                }
                loop {
                    out.push(self.value(depth + 1)?);
                    self.space();
                    if self.eat(b']') {
                        return Ok(Array(out));
                    }
                    if !self.eat(b',') {
                        return Err(Invalid);
                    }
                }
            }
            b'{' => {
                self.i += 1;
                let mut out = Vec::new();
                self.space();
                if self.eat(b'}') {
                    return Ok(Object(out));
                }
                loop {
                    self.space();
                    if self.s.get(self.i) != Some(&b'"') {
                        return Err(Invalid);
                    }
                    let key = self.string()?;
                    self.space();
                    if !self.eat(b':') {
                        return Err(Invalid);
                    }
                    out.push((key, self.value(depth + 1)?));
                    self.space();
                    if self.eat(b'}') {
                        return Ok(Object(out));
                    }
                    if !self.eat(b',') {
                        return Err(Invalid);
                    }
                }
            }
            b't' if self.word("true") => Ok(Bool(true)),
            b'f' if self.word("false") => Ok(Bool(false)),
            b'n' if self.word("null") => Ok(Null),
            b'-' | b'0'..=b'9' | b'N' | b'I' => self.number(),
            _ => Err(Invalid),
        }
    }

    fn digits(&mut self) -> usize {
        let start = self.i;
        while matches!(self.s.get(self.i), Some(b'0'..=b'9')) {
            self.i += 1;
        }
        self.i - start
    }

    fn number(&mut self) -> Result<Value<'a>, Invalid> {
        let start = self.i;
        for w in ["NaN", "Infinity", "-Infinity"] {
            if self.word(w) {
                return if self.strict { Err(Invalid) } else { Ok(Number(w.as_bytes())) };
            }
        }
        self.eat(b'-');
        let zero = self.s.get(self.i) == Some(&b'0');
        let whole = if zero { self.i += 1; 1 } else { self.digits() };
        if whole == 0 {
            return Err(Invalid);
        }
        let mut int = true;
        // A "." or "e" without digits after it isn't part of the number, and
        // then nothing that may follow a number does.
        let back = self.i;
        if self.eat(b'.') {
            if self.digits() > 0 { int = false } else { self.i = back }
        }
        let back = self.i;
        if self.eat(b'e') || self.eat(b'E') {
            if !self.eat(b'-') {
                self.eat(b'+');
            }
            if self.digits() > 0 { int = false } else { self.i = back }
        }
        if int && !self.strict && whole > MAX_INT_DIGITS {
            return Err(Invalid);
        }
        Ok(Number(&self.s[start..self.i]))
    }

    fn string(&mut self) -> Result<Cow<'a, [u8]>, Invalid> {
        self.i += 1;
        let start = self.i;
        let mut out: Vec<u8> = Vec::new();
        let mut from = start;
        loop {
            let rest = &self.s[self.i..];
            self.i += crate::text::position(rest, |b| (b == b'"') | (b == b'\\') | (b < 0x20)).ok_or(Invalid)?;
            let plain = &self.s[from..self.i];
            match self.s[self.i] {
                b'"' => {
                    self.i += 1;
                    if from == start {
                        return Ok(Cow::Borrowed(plain));
                    }
                    out.extend_from_slice(plain);
                    return Ok(Cow::Owned(out));
                }
                b'\\' => {
                    out.extend_from_slice(plain);
                    self.i += 1;
                    let c = *self.s.get(self.i).ok_or(Invalid)?;
                    self.i += 1;
                    match c {
                        b'"' | b'\\' | b'/' => out.push(c),
                        b'n' => out.push(b'\n'),
                        b't' => out.push(b'\t'),
                        b'r' => out.push(b'\r'),
                        b'b' => out.push(8),
                        b'f' => out.push(12),
                        b'u' => {
                            let mut c = self.hex4()?;
                            if (0xd800..0xdc00).contains(&c) && self.s[self.i..].starts_with(b"\\u") {
                                let back = self.i;
                                self.i += 2;
                                match self.hex4()? {
                                    low @ 0xdc00..=0xdfff => c = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00),
                                    _ => self.i = back,
                                }
                            }
                            push_point(&mut out, c);
                        }
                        _ => return Err(Invalid),
                    }
                    from = self.i;
                }
                _ => return Err(Invalid),
            }
        }
    }

    fn hex4(&mut self) -> Result<u32, Invalid> {
        let h = self.s.get(self.i..self.i + 4).ok_or(Invalid)?;
        self.i += 4;
        h.iter().try_fold(0, |v, b| (*b as char).to_digit(16).map(|d| v * 16 + d)).ok_or(Invalid)
    }
}

/// UTF-8 for `c`, and the same three-byte form for half a surrogate pair.
fn push_point(out: &mut Vec<u8>, c: u32) {
    match char::from_u32(c) {
        Some(c) => out.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
        None => out.extend_from_slice(&[0xe0 | (c >> 12) as u8, 0x80 | (c >> 6 & 0x3f) as u8, 0x80 | (c & 0x3f) as u8]),
    }
}

/// Writes `s` as a JSON string, as json.dumps(ensure_ascii=False) does. Half a
/// surrogate pair becomes "?", so the output is always UTF-8.
pub fn write_str(out: &mut Vec<u8>, s: &[u8]) {
    out.push(b'"');
    let mut from = 0;
    for (i, b) in s.iter().enumerate() {
        let short: &[u8] = match b {
            b'"' => b"\\\"",
            b'\\' => b"\\\\",
            b'\n' => b"\\n",
            b'\r' => b"\\r",
            b'\t' => b"\\t",
            8 => b"\\b",
            12 => b"\\f",
            0..=0x1f => {
                out.extend_from_slice(&s[from..i]);
                out.extend_from_slice(format!("\\u{b:04x}").as_bytes());
                from = i + 1;
                continue;
            }
            0xed if s.get(i + 1).is_some_and(|n| *n >= 0xa0) => {
                out.extend_from_slice(&s[from..i]);
                out.push(b'?');
                from = i + 3;
                continue;
            }
            _ => continue,
        };
        out.extend_from_slice(&s[from..i]);
        out.extend_from_slice(short);
        from = i + 1;
    }
    out.extend_from_slice(&s[from..]);
    out.push(b'"');
}

/// Writes `v` as json.dumps(ensure_ascii=False) does, with its spaces.
pub fn write(out: &mut Vec<u8>, v: &Value) {
    match v {
        Null => out.extend_from_slice(b"null"),
        Bool(b) => out.extend_from_slice(if *b { b"true" } else { b"false" }),
        Number(n) => out.extend_from_slice(n),
        String(s) => write_str(out, s),
        Array(a) => {
            out.push(b'[');
            for (n, v) in a.iter().enumerate() {
                if n > 0 {
                    out.extend_from_slice(b", ");
                }
                write(out, v);
            }
            out.push(b']');
        }
        Object(o) => {
            out.push(b'{');
            for (n, (k, v)) in o.iter().enumerate() {
                if n > 0 {
                    out.extend_from_slice(b", ");
                }
                write_str(out, k);
                out.extend_from_slice(b": ");
                write(out, v);
            }
            out.push(b'}');
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn again(s: &str) -> std::string::String {
        let mut out = Vec::new();
        write(&mut out, &parse(s.as_bytes()).unwrap());
        std::string::String::from_utf8(out).unwrap()
    }

    #[test]
    fn reads_what_python_reads() {
        assert_eq!(again(r#" {"a":[1,-0.5e+3,true,null,"\u00e9\n\ud83d\ude00\/"],"b":{}} "#), r#"{"a": [1, -0.5e+3, true, null, "é\n😀/"], "b": {}}"#);
        assert_eq!(again("[NaN,-Infinity]"), "[NaN, -Infinity]");
        for bad in ["", "{", "[1,]", "{\"a\":1,}", "01", "1.", "+1", "'a'", "\"a", "\"\t\"", "[1] x", "\"\\x\"", "\"\\u12\"", "nul", "{a:1}", "-"] {
            assert!(parse(bad.as_bytes()).is_err(), "{bad}");
        }
        assert!(parse_strict(b"[NaN]").is_err());
    }

    #[test]
    fn keeps_half_a_surrogate_pair() {
        let v = parse(br#""a\ud83dz""#).unwrap();
        assert_eq!(v.str().unwrap(), b"a\xed\xa0\xbdz");
        assert_eq!(again(r#""a\ud83dz""#), "\"a?z\"");
    }

    #[test]
    fn deep_nesting_is_refused_not_a_crash() {
        let deep = |n| "[".repeat(n) + &"]".repeat(n);
        assert!(parse(deep(200_000).as_bytes()).is_err());
        assert!(parse(deep(1000).as_bytes()).is_ok());
    }

    #[test]
    fn compares_like_python() {
        assert_eq!(parse(br#"{"a":1,"b":[2]}"#).unwrap(), parse(br#"{"b":[2],"a":1}"#).unwrap());
        assert_ne!(parse(br#"{"a":1}"#).unwrap(), parse(br#"{"a":"1"}"#).unwrap());
        assert_eq!(parse(br#"{"a":1,"a":2}"#).unwrap().get("a").unwrap().index(), Some(2));
    }
}
