//! An experiment, not something the bar uses: the search in lib/Clip.js and
//! providers/bookmarks.js as a program that stays running, asked over a pipe,
//! which is the only way QML can use Rust without a compiled Qt plugin.
//!
//! search DATA.json   then lines on stdin: "c words…" (clips) or "b words…"
//! Answers each with a line: [[index, score], …]
use commandbar::json::{self, Value};
use std::io::{BufRead, Write};

fn word_start(hay: &[u8], i: usize) -> bool {
    i == 0 || !matches!(hay[i - 1], b'a'..=b'z' | b'0'..=b'9')
}

/// fuzzy() in providers/bookmarks.js, score for score.
fn fuzzy(needle: &[u8], hay: &[u8]) -> f64 {
    let (n, h) = (needle.len(), hay.len());
    if n > h {
        return 0.0;
    }
    if let Some(at) = hay.windows(n).position(|w| w == needle) {
        return 100.0 + if word_start(hay, at) { 40.0 } else { 0.0 } + if at == 0 { 20.0 } else { 0.0 } - at.min(30) as f64 * 0.3 + n as f64 * 2.0;
    }
    let (mut score, mut run, mut j, mut first, mut next) = (0.0, 0, 0, None, usize::MAX);
    for c in needle {
        match hay[j..].iter().position(|x| x == c) {
            Some(skip) => j += skip,
            None => return 0.0,
        }
        first.get_or_insert(j);
        run = if j == next { run + 1 } else { 0 };
        score += 1.0 + if word_start(hay, j) { 6.0 } else { 0.0 } + run as f64 * 3.0;
        j += 1;
        next = j;
    }
    let first = first.unwrap_or(0);
    score - first.min(20) as f64 * 0.2 - (j - first - n) as f64 * 0.15
}

fn main() {
    let data = std::fs::read(std::env::args().nth(1).expect("DATA.json")).unwrap();
    let data = json::parse(&data).unwrap();
    let texts = |v: &Value| v.array().unwrap().iter().map(|s| s.str().unwrap().to_ascii_lowercase()).collect::<Vec<_>>();
    let clips = texts(data.get("clips").unwrap());
    // [title, short address, folder] of each
    let marks: Vec<Vec<Vec<u8>>> = data.get("bookmarks").unwrap().array().unwrap().iter().map(texts).collect();
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let (what, query) = line.split_once(' ').unwrap_or((&line, ""));
        let query = query.to_lowercase();
        let words: Vec<&[u8]> = query.split_whitespace().map(str::as_bytes).collect();
        let mut hits: Vec<(usize, f64)> = if what == "c" {
            let finders: Vec<_> = words.iter().map(|w| std::str::from_utf8(w).unwrap()).collect();
            // Clips are UTF-8 here, so str's fast substring search can be used.
            let has = |c: &Vec<u8>| std::str::from_utf8(c).is_ok_and(|c| finders.iter().all(|w| c.contains(w)));
            clips.iter().enumerate().filter(|(_, c)| has(c)).map(|(i, _)| (i, 1.0)).collect()
        } else {
            let rank = |m: &Vec<Vec<u8>>| {
                let best = |w: &&[u8]| fuzzy(w, &m[0]).max(fuzzy(w, &m[1]) * 0.8).max(fuzzy(w, &m[2]) * 0.5);
                words.iter().map(best).try_fold(0.0, |t, b| (b > 0.0).then_some(t + b)).unwrap_or(0.0) / words.len() as f64
            };
            marks.iter().enumerate().map(|(i, m)| (i, rank(m))).filter(|h| h.1 > 0.0).collect()
        };
        if what == "b" {
            hits.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
            hits.truncate(20);
        }
        writeln!(out, "[{}]", hits.iter().map(|(i, r)| format!("[{i},{r:.6}]")).collect::<Vec<_>>().join(",")).unwrap();
        out.flush().unwrap();
    }
}
