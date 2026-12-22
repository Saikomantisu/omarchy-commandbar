//! Text as the Python helpers count and check it: by code point, not by byte.
//!
//! Text is kept as bytes in UTF-8, except that half of a surrogate pair, which
//! JSON can hold ("\ud83d" on its own) and UTF-8 can't, is kept in the three
//! bytes it would take. A Rust `String` would have to refuse or change it, and
//! then an entry's key would differ from the Python helper's.

/// The code points of `s`: (value, start, end).
pub struct Points<'a> {
    s: &'a [u8],
    at: usize,
}

pub fn points(s: &[u8]) -> Points<'_> {
    Points { s, at: 0 }
}

impl Iterator for Points<'_> {
    type Item = (u32, usize, usize);
    fn next(&mut self) -> Option<Self::Item> {
        let start = self.at;
        let b = *self.s.get(start)?;
        let (len, first) = match b {
            0..=0x7f => (1, b as u32),
            0..=0xdf => (2, b as u32 & 0x1f),
            0..=0xef => (3, b as u32 & 0x0f),
            _ => (4, b as u32 & 0x07),
        };
        let end = (start + len).min(self.s.len());
        let value = self.s[start + 1..end].iter().fold(first, |v, c| v << 6 | (*c as u32 & 0x3f));
        self.at = end;
        Some((value, start, end))
    }
}

/// How many code points `s` has.
pub fn len(s: &[u8]) -> usize {
    s.iter().filter(|b| **b & 0xc0 != 0x80).count()
}

/// The first `n` code points of `s`.
pub fn first(s: &[u8], n: usize) -> &[u8] {
    if s.len() <= n {
        return s;
    }
    let mut seen = 0;
    for (i, b) in s.iter().enumerate() {
        if b & 0xc0 != 0x80 {
            if seen == n {
                return &s[..i];
            }
            seen += 1;
        }
    }
    s
}

/// Control characters but tab and newline, characters that reorder or hide
/// text, and halves of surrogate pairs. None of them is ever shown. The same
/// list as UNSAFE in bin/commandbar-clipboard and lib/Clip.js.
pub fn is_unsafe(c: u32) -> bool {
    matches!(c,
        0x00..=0x08 | 0x0b..=0x1f | 0x7f..=0x9f | 0x61c | 0x200b | 0x200e | 0x200f | 0x202a..=0x202e
        | 0x2028 | 0x2029 | 0x2060..=0x206f | 0xfeff | 0xfff9..=0xfffb | 0xd800..=0xdfff | 0xe0000..=0xe007f)
}

/// Whitespace as Python's str.strip() and \s see it.
pub fn is_space(c: u32) -> bool {
    matches!(c,
        0x09..=0x0d | 0x1c..=0x20 | 0x85 | 0xa0 | 0x1680 | 0x2000..=0x200a | 0x2028 | 0x2029 | 0x202f | 0x205f | 0x3000)
}

pub fn strip(s: &[u8]) -> &[u8] {
    let Some((_, start, _)) = points(s).find(|p| !is_space(p.0)) else { return b"" };
    let mut end = s.len();
    loop {
        let mut i = end - 1;
        while s[i] & 0xc0 == 0x80 {
            i -= 1;
        }
        match points(&s[i..end]).next() {
            Some((c, ..)) if is_space(c) => end = i,
            _ => return &s[start..end],
        }
    }
}

/// Line endings as "\n", and nothing that `is_unsafe`.
pub fn clean(s: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len());
    for (c, start, end) in points(s) {
        if c == 0x0d {
            if s.get(end) != Some(&b'\n') {
                out.push(b'\n');
            }
        } else if !is_unsafe(c) {
            out.extend_from_slice(&s[start..end]);
        }
    }
    out
}

/// Halves of surrogate pairs, which UTF-8 can't hold, become U+FFFD.
pub fn scalar(s: &[u8]) -> Vec<u8> {
    replace_surrogates(s, "\u{fffd}".as_bytes())
}

pub fn replace_surrogates(s: &[u8], with: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len());
    let mut from = 0;
    // In UTF-8 a surrogate, and nothing else, is 0xED followed by 0xA0 or more.
    for i in 0..s.len().saturating_sub(2) {
        if s[i] == 0xed && s[i + 1] >= 0xa0 {
            out.extend_from_slice(&s[from..i]);
            out.extend_from_slice(with);
            from = i + 3;
        }
    }
    out.extend_from_slice(&s[from..]);
    out
}

/// Lines as Python's str.splitlines() finds them.
pub fn lines(s: &[u8]) -> Vec<&[u8]> {
    let mut out = Vec::new();
    let mut from = 0;
    for (c, start, end) in points(s) {
        if start < from {
            continue; // the "\n" of a "\r\n"
        }
        if matches!(c, 0x0a..=0x0d | 0x1c..=0x1e | 0x85 | 0x2028 | 0x2029) {
            out.push(&s[from..start]);
            from = if c == 0x0d && s.get(end) == Some(&b'\n') { end + 1 } else { end };
        }
    }
    if from < s.len() {
        out.push(&s[from..]);
    }
    out
}

pub fn contains(s: &[u8], needle: &[u8]) -> bool {
    find(s, needle).is_some()
}

pub fn find(s: &[u8], needle: &[u8]) -> Option<usize> {
    s.windows(needle.len()).position(|w| w == needle)
}

/// Percent-decoding as Python's unquote() does it: each run of ASCII is
/// decoded on its own, and bytes that aren't UTF-8 become U+FFFD.
pub fn unquote(s: &[u8]) -> Vec<u8> {
    if !s.contains(&b'%') {
        return s.to_vec();
    }
    let mut out = Vec::with_capacity(s.len());
    let mut i = 0;
    while i < s.len() {
        let ascii = s[i] < 0x80;
        let end = s[i..].iter().position(|b| (*b < 0x80) != ascii).map_or(s.len(), |n| i + n);
        if ascii {
            let (run, mut raw, mut j) = (&s[i..end], Vec::new(), 0);
            while j < run.len() {
                let hex = |k: usize| run.get(k).and_then(|b| (*b as char).to_digit(16));
                if let (b'%', Some(a), Some(b)) = (run[j], hex(j + 1), hex(j + 2)) {
                    raw.push((a * 16 + b) as u8);
                    j += 3;
                } else {
                    raw.push(run[j]);
                    j += 1;
                }
            }
            out.extend_from_slice(String::from_utf8_lossy(&raw).as_bytes());
        } else {
            out.extend_from_slice(&s[i..end]);
        }
        i = end;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_and_cuts_by_code_point() {
        assert_eq!(len("aé漢🔥".as_bytes()), 4);
        assert_eq!(first("aé漢🔥".as_bytes(), 3), "aé漢".as_bytes());
        assert_eq!(first(b"ab", 5), b"ab");
    }

    #[test]
    fn strips_and_cleans() {
        assert_eq!(strip("\u{a0} a b\u{3000}\n".as_bytes()), b"a b");
        assert_eq!(strip(b" \t\n"), b"");
        assert_eq!(clean("a\u{1b}[31mb\u{202e}c\r\nd\re\u{e0041}".as_bytes()), b"a[31mbc\nd\ne");
        assert_eq!(scalar(b"a\xed\xa0\xbdb"), "a\u{fffd}b".as_bytes());
        assert_eq!(scalar("\u{d7ff}".as_bytes()), "\u{d7ff}".as_bytes());
    }

    #[test]
    fn splits_and_unquotes() {
        assert_eq!(lines(b"a\r\nb\n\nc"), [&b"a"[..], b"b", b"", b"c"]);
        assert_eq!(unquote(b"/a%20b%zz%C3%A9%ff"), "/a b%zzé\u{fffd}".as_bytes());
    }
}
