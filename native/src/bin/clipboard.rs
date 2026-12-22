//! Reads Omarchy's clipboard history for Command Bar, acts on an entry, and
//! keeps pins: bin/commandbar-clipboard in Rust, with the same arguments,
//! requests, output and refusals. That file's notes on why each check is there
//! hold here too. In short, every entry is untrusted: its text never goes into
//! a command line, links open only when they are plain http(s) or mailto
//! addresses, files only show their folder, and images only come from
//! Omarchy's image folder with the first bytes of the type they claim to be.
//!
//! Usage: commandbar-clipboard list [STAMP]
//!        commandbar-clipboard preview|paste|copy|open|tidy|pin|unpin < request
//!        commandbar-clipboard --version   how services/Helpers.qml sees that it runs

use commandbar::cache::{self, uid, Dir, Lock};
use commandbar::json::{self, Value};
use commandbar::text::{self, clean, first, is_unsafe, points, scalar, strip};
use sha2::{Digest, Sha256};
use std::borrow::Cow;
use std::ffi::OsStr;
use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{self, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::time::{Duration, Instant};

const PINS_NAME: &str = "clipboard-pins.json";
const MAX_HISTORY_BYTES: u64 = 48 * 1024 * 1024; // the file is read whole; past this it is left alone
const MAX_ENTRIES: usize = 500; // what Omarchy keeps
const LIST_CHARS: usize = 2000; // of each entry, for the list and search; same as in lib/Clip.js
const PREVIEW_CHARS: usize = 8000; // of the selected entry
const MAX_PATHS: usize = 20;
const MAX_SCAN: usize = 65536; // how far into an entry file paths and hidden characters are looked for
const MAX_REQUEST: usize = 64 * 1024;
const MAX_COLOUR: usize = 64;
const MAX_TIDY: usize = 256 * 1024;
const MAX_TIDY_OUT: usize = 1024 * 1024;
const MAX_TIDY_DEPTH: usize = 100;
const MAX_PINS: usize = 50;
const MAX_PIN_CHARS: usize = 32768;
const MAX_IMAGE_BYTES: u64 = 40 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 40 * 1000 * 1000;
const IMAGE_TYPES: [&str; 6] = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/tiff"];
const TEXT_TYPE: &str = "text/plain;charset=utf-8";

/// Shown to the user as it is, so it never holds any of an entry's text.
struct Refused(String);
type Result<T> = std::result::Result<T, Refused>;

fn refuse<T>(why: &str) -> Result<T> {
    Err(Refused(why.into()))
}

// ---------------------------------------------------------------- reading

fn history_path() -> PathBuf {
    commandbar::home().join(".local/state/omarchy/clipboard-history.json")
}

fn pins_path() -> PathBuf {
    cache::dir().join(PINS_NAME)
}

fn images_dir() -> PathBuf {
    commandbar::env_path("XDG_STATE_HOME").unwrap_or_else(|| commandbar::home().join(".local/state")).join("omarchy/clipboard-images")
}

/// Changes whenever the history or the pins do.
fn stamps() -> String {
    [history_path(), pins_path()]
        .map(|p| match fs::symlink_metadata(p) {
            Ok(st) => format!("{}:{}:{}", st.ino(), st.size(), st.mtime() as i128 * 1_000_000_000 + st.mtime_nsec() as i128),
            Err(_) => "-".into(),
        })
        .join("/")
}

/// Opens a file for reading, but never through a symlink and never waiting on
/// a pipe.
fn open_plain(path: &Path) -> io::Result<(File, Metadata)> {
    let f = OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK).open(path)?;
    let st = f.metadata()?;
    Ok((f, st))
}

fn yours(st: &Metadata) -> bool {
    st.is_file() && st.uid() == uid()
}

/// The history file's bytes, or None when there is none. Refuses a symlink,
/// another user's file or one over the size cap.
fn read_history() -> Result<Option<Vec<u8>>> {
    let (f, st) = match open_plain(&history_path()) {
        Ok(x) => x,
        Err(e) if matches!(e.raw_os_error(), Some(libc::ENOENT | libc::ENOTDIR)) => return Ok(None),
        Err(_) => return refuse("Omarchy's clipboard history can't be opened"),
    };
    if !yours(&st) {
        return refuse("Omarchy's clipboard history isn't a regular file of yours");
    }
    let mut data = Vec::new();
    if st.len() <= MAX_HISTORY_BYTES {
        data.reserve_exact(st.len() as usize + 1);
        if f.take(MAX_HISTORY_BYTES + 1).read_to_end(&mut data).is_err() {
            return refuse("Omarchy's clipboard history can't be opened");
        }
    }
    if st.len() > MAX_HISTORY_BYTES || data.len() as u64 > MAX_HISTORY_BYTES {
        return refuse(&format!("Omarchy's clipboard history is over {} MB", MAX_HISTORY_BYTES >> 20));
    }
    Ok(Some(data))
}

/// Keeps `data` until the program ends, which it is about to: the entries
/// borrow from it.
fn keep(data: Vec<u8>) -> &'static [u8] {
    if std::str::from_utf8(&data).is_ok() {
        return data.leak();
    }
    String::from_utf8_lossy(&data).into_owned().into_bytes().leak()
}

type Entry = Value<'static>;

fn history() -> Result<Option<Vec<Entry>>> {
    let Some(data) = read_history()? else { return Ok(None) };
    match json::parse(keep(data)) {
        Ok(Value::Array(mut entries)) => {
            entries.truncate(MAX_ENTRIES);
            Ok(Some(entries))
        }
        _ => refuse("Omarchy's clipboard history can't be read"),
    }
}

fn is_image(entry: &Entry) -> bool {
    entry.get("type").and_then(Value::str) == Some(b"image")
}

fn entry_text(entry: &Entry) -> Option<&[u8]> {
    match entry {
        Value::String(s) => Some(s),
        _ if entry.get("type").and_then(Value::str) == Some(b"text") => entry.get("text")?.str(),
        _ => None,
    }
}

fn key_of(entry: &Entry) -> String {
    let (kind, value) = if is_image(entry) {
        ("image:", entry.get("path").and_then(Value::str))
    } else {
        ("text:", entry_text(entry))
    };
    let hash = Sha256::new().chain_update(kind).chain_update(value.unwrap_or_default()).finalize();
    hash[..10].iter().map(|b| format!("{b:02x}")).collect()
}

/// file:// lines, decoded, as Omarchy reads them.
fn file_paths(s: &[u8]) -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    for line in text::lines(first(s, MAX_SCAN)) {
        let Some(p) = strip(line).strip_prefix(b"file://") else { continue };
        let p = text::unquote(if p.starts_with(b"localhost/") { &p[9..] } else { p });
        if p.first() == Some(&b'/') && !p.contains(&0) {
            out.push(p);
            if out.len() >= MAX_PATHS {
                break;
            }
        }
    }
    out
}

// ---------------------------------------------------------------- images

/// The entry's type when it's one Omarchy writes, "" when it isn't.
fn mime_of(entry: &Entry) -> &'static str {
    match entry.get("mime") {
        None => IMAGE_TYPES[0],
        Some(m) => IMAGE_TYPES.into_iter().find(|t| m.str() == Some(t.as_bytes())).unwrap_or(""),
    }
}

/// What Omarchy's capture.sh writes: 64 hex digits and an image's extension.
fn is_image_name(name: &[u8]) -> bool {
    name.len() > 65
        && name[..64].iter().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        && matches!(&name[64..], b".png" | b".jpg" | b".jpeg" | b".webp" | b".gif" | b".bmp" | b".tif" | b".tiff")
}

struct Image {
    file: File,
    path: PathBuf, // with every symlink resolved
    bytes: u64,
}

/// The entry's image, open, or None: only a regular file of yours, directly in
/// Omarchy's image folder, named as Omarchy names them.
fn image_file(entry: &Entry) -> Option<Image> {
    let path = entry.get("path")?.str()?;
    if mime_of(entry).is_empty() {
        return None;
    }
    let cut = path.iter().rposition(|b| *b == b'/')? + 1;
    let (folder, name) = path.split_at(cut);
    if !is_image_name(name) {
        return None;
    }
    let dir = fs::canonicalize(images_dir()).ok()?;
    if fs::canonicalize(OsStr::from_bytes(folder)).ok()? != dir {
        return None;
    }
    let path = dir.join(OsStr::from_bytes(name));
    let (file, st) = open_plain(&path).ok()?;
    if !yours(&st) || st.len() == 0 || st.len() > MAX_IMAGE_BYTES {
        return None;
    }
    Some(Image { file, path, bytes: st.len() })
}

fn number(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0, |v, b| v << 8 | *b as u64)
}

fn little(bytes: &[u8]) -> u64 {
    bytes.iter().rev().fold(0, |v, b| v << 8 | *b as u64)
}

fn jpeg_size(d: &[u8]) -> Option<(u64, u64)> {
    let mut i = 2;
    while i + 9 <= d.len() && d[i] == 0xff {
        let (marker, length) = (d[i + 1], number(&d[i + 2..i + 4]) as usize);
        if matches!(marker, 0xc0..=0xcf) && !matches!(marker, 0xc4 | 0xc8 | 0xcc) {
            return Some((number(&d[i + 7..i + 9]), number(&d[i + 5..i + 7])));
        }
        if length < 2 {
            return None;
        }
        i += 2 + length;
    }
    None
}

/// Width and height from an image's first bytes, or None. Qt picks its decoder
/// from the content, not the name, so this is also what keeps an SVG or a TIFF
/// called .png away from it: only these five types are previewed.
fn image_size(d: &[u8]) -> Option<(u64, u64)> {
    if d.len() >= 24 && d.starts_with(b"\x89PNG\r\n\x1a\n") && &d[12..16] == b"IHDR" {
        return Some((number(&d[16..20]), number(&d[20..24])));
    }
    if d.len() >= 10 && (d.starts_with(b"GIF87a") || d.starts_with(b"GIF89a")) {
        return Some((little(&d[6..8]), little(&d[8..10])));
    }
    if d.len() >= 26 && d.starts_with(b"BM") && little(&d[14..18]) >= 40 {
        // A negative width leaves no pixels, so it isn't shown.
        let (w, h) = (little(&d[18..22]) as u32 as i32, little(&d[22..26]) as u32 as i32);
        return Some((w.max(0) as u64, h.unsigned_abs() as u64));
    }
    if d.len() >= 30 && d.starts_with(b"RIFF") && &d[8..12] == b"WEBP" {
        match &d[12..16] {
            b"VP8X" => return Some((1 + little(&d[24..27]), 1 + little(&d[27..30]))),
            b"VP8L" if d[20] == 0x2f => {
                let bits = little(&d[21..25]);
                return Some((1 + (bits & 0x3fff), 1 + (bits >> 14 & 0x3fff)));
            }
            b"VP8 " if &d[23..26] == b"\x9d\x01\x2a" => return Some((little(&d[26..28]) & 0x3fff, little(&d[28..30]) & 0x3fff)),
            _ => {}
        }
    }
    if d.starts_with(b"\xff\xd8\xff") {
        return jpeg_size(d);
    }
    None
}

struct Seen {
    bytes: u64,
    size: Option<(u64, u64)>,
    path: Option<PathBuf>, // only when it may be decoded
}

fn look(entry: &Entry) -> Option<Seen> {
    let mut image = image_file(entry)?;
    let mut head = Vec::new();
    let _ = (&mut image.file).take(32).read_to_end(&mut head);
    if head.starts_with(b"\xff\xd8") {
        let _ = (&mut image.file).take(MAX_SCAN as u64).read_to_end(&mut head);
    }
    let size = image_size(&head);
    let fits = size.is_some_and(|(w, h)| (1..=MAX_IMAGE_PIXELS).contains(&w.saturating_mul(h)));
    Some(Seen { bytes: image.bytes, size, path: fits.then_some(image.path) })
}

// ---------------------------------------------------------------- pins

fn pin_value(pin: &[u8]) -> Entry {
    Value::String(Cow::Owned(pin.to_vec()))
}

fn parse_pins(data: Vec<u8>) -> Result<Vec<Entry>> {
    if data.is_empty() {
        return Ok(Vec::new());
    }
    match (std::str::from_utf8(&data).is_ok(), json::parse(data.leak())) {
        (true, Ok(Value::Array(pins))) => Ok(pins
            .into_iter()
            .filter(|p| p.str().is_some_and(|s| !strip(s).is_empty() && text::len(s) <= MAX_PIN_CHARS))
            .take(MAX_PINS)
            .collect()),
        _ => refuse("Your pins file can't be read"),
    }
}

/// The pinned texts, newest first.
fn pins() -> Result<Vec<Entry>> {
    if fs::symlink_metadata(pins_path()).is_err() {
        return Ok(Vec::new());
    }
    match Dir::open(&cache::dir(), Lock::Shared).and_then(|d| d.read(PINS_NAME)) {
        Ok(data) => parse_pins(data),
        Err(_) => refuse("Your pins file can't be read"),
    }
}

/// Saves what `change` makes of the pins, with the folder locked throughout.
fn change_pins(change: impl FnOnce(Vec<Entry>) -> Result<Vec<Entry>>) -> Result<()> {
    let failed = |_| Refused("Your pins can't be saved".into());
    let dir = Dir::open(&cache::dir(), Lock::Exclusive).map_err(failed)?;
    let pins = change(parse_pins(dir.read(PINS_NAME).map_err(failed)?)?)?;
    let mut out = Vec::new();
    json::write(&mut out, &Value::Array(pins));
    dir.write(PINS_NAME, &out).map_err(failed)
}

fn pin(entry: &Entry) -> Result<()> {
    let Some(s) = entry_text(entry) else { return refuse("Images can't be pinned") };
    if text::len(s) > MAX_PIN_CHARS {
        return refuse("That's too long to pin");
    }
    let (new, key) = (pin_value(&scalar(s)), key_of(entry));
    change_pins(|mut pins| {
        pins.retain(|p| key_of(p) != key);
        if pins.len() >= MAX_PINS {
            return refuse(&format!("You already have {MAX_PINS} pins, so unpin one first"));
        }
        pins.insert(0, new);
        Ok(pins)
    })
}

fn unpin(key: &[u8]) -> Result<()> {
    change_pins(|mut pins| {
        pins.retain(|p| key_of(p).as_bytes() != key);
        Ok(pins)
    })
}

// ---------------------------------------------------------------- list

/// Adds an entry to the list, unless it's one that can't be shown.
fn summary(out: &mut Vec<u8>, index: i64, entry: &Entry) {
    let image = is_image(entry);
    let s = entry_text(entry).unwrap_or_default();
    if !image && strip(s).is_empty() {
        return;
    }
    if out.last() == Some(&b'}') {
        out.push(b',');
    }
    let _ = write!(out, "{{\"i\":{index},\"key\":\"{}\",\"type\":", key_of(entry));
    if image {
        let seen = look(entry);
        let _ = write!(out, "\"image\",\"mime\":\"{}\",\"path\":", mime_of(entry));
        json::write_str(out, seen.as_ref().and_then(|s| s.path.as_ref()).map_or(b"", |p| p.as_os_str().as_bytes()));
        if let Some(seen) = seen {
            let _ = write!(out, ",\"bytes\":{}", seen.bytes);
            if let Some((w, h)) = seen.size {
                let _ = write!(out, ",\"width\":{w},\"height\":{h}");
            }
        }
        out.push(b'}');
        return;
    }
    let scan = first(s, MAX_SCAN);
    let hidden = text::count_hidden(scan);
    let paths = if text::has_file_link(scan) { file_paths(s) } else { Vec::new() };
    out.extend_from_slice(if paths.is_empty() { b"\"text\",\"text\":" } else { b"\"file\",\"text\":" });
    json::write_str(out, &clean(first(s, LIST_CHARS)));
    let lines = 1 + s.iter().filter(|b| **b == b'\n').count();
    let _ = write!(out, ",\"length\":{},\"lines\":{lines}", text::len(s));
    if hidden > 0 {
        let _ = write!(out, ",\"hidden\":{hidden}");
    }
    for (n, p) in paths.iter().enumerate() {
        out.extend_from_slice(if n == 0 { b",\"paths\":[" } else { b"," });
        json::write_str(out, &clean(p));
    }
    out.extend_from_slice(if paths.is_empty() { b"}" } else { b"]}" });
}

fn list(known: &str) -> Vec<u8> {
    let stamp = stamps(); // before reading, so a change made meanwhile is seen next time
    if known == stamp {
        return b"{\"unchanged\":true}".to_vec();
    }
    let mut problem = String::new();
    let entries = history().unwrap_or_else(|e| {
        problem = e.0;
        None
    });
    let pins = pins().unwrap_or_else(|e| {
        if problem.is_empty() {
            problem = e.0;
        }
        Vec::new()
    });
    let mut out = Vec::with_capacity(256 * 1024);
    let _ = write!(out, "{{\"stamp\":\"{stamp}\",\"available\":{},\"problem\":", entries.is_some());
    json::write_str(&mut out, problem.as_bytes());
    out.extend_from_slice(b",\"pins\":[");
    for p in &pins {
        summary(&mut out, -1, p);
    }
    out.extend_from_slice(b"],\"entries\":[");
    for (i, e) in entries.iter().flatten().enumerate() {
        summary(&mut out, i as i64, e);
    }
    out.extend_from_slice(b"]}");
    out
}

// ---------------------------------------------------------------- acting

fn request() -> Result<Entry> {
    let mut data = Vec::new();
    let read = io::stdin().lock().take(MAX_REQUEST as u64 + 1).read_to_end(&mut data);
    if read.is_ok() && data.len() <= MAX_REQUEST && std::str::from_utf8(&data).is_ok() {
        if let Ok(req) = json::parse(data.leak()) {
            if req.is_object() {
                return Ok(req);
            }
        }
    }
    refuse("Bad request")
}

/// The entry a request names. The key is a hash of the whole entry, so what
/// comes back is always what was on screen, even if a copy made since has
/// moved it; if it's gone, nothing else stands in for it.
fn find(req: &Entry) -> Result<Entry> {
    let key = req.get("key").and_then(Value::str).unwrap_or_default();
    if key.len() != 20 || !key.iter().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return refuse("Bad request");
    }
    let pinned = matches!(req.get("pin"), Some(Value::Bool(true)));
    let mut entries = if pinned { pins()? } else { history()?.unwrap_or_default() };
    let is = |e: &Entry| key_of(e).as_bytes() == key;
    let at = req.get("i").and_then(Value::index).filter(|i| entries.get(*i).is_some_and(is));
    match at.or_else(|| entries.iter().position(is)) {
        Some(i) => Ok(entries.swap_remove(i)),
        None => refuse("That copy is no longer in the history"),
    }
}

/// Runs a program with `input` on its stdin and gives back what it printed, or
/// None if it didn't start, failed or took longer than `limit`.
fn run(argv: &[&str], input: Vec<u8>, want_output: bool, limit: Duration) -> Option<Vec<u8>> {
    let mut child = Command::new(argv[0])
        .args(&argv[1..])
        .stdin(Stdio::piped())
        .stdout(if want_output { Stdio::piped() } else { Stdio::null() })
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let (stdin, stdout) = (child.stdin.take(), child.stdout.take());
    // Written from a thread, so a program that doesn't read can't hold us past the limit.
    std::thread::spawn(move || stdin.map(|mut s| s.write_all(&input)));
    let output = stdout.map(|mut s| {
        std::thread::spawn(move || {
            let mut out = Vec::new();
            let _ = s.read_to_end(&mut out);
            out
        })
    });
    let end = Instant::now() + limit;
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Some(output.and_then(|o| o.join().ok()).unwrap_or_default()),
            Ok(None) if Instant::now() < end => std::thread::sleep(Duration::from_millis(1)),
            Ok(Some(_)) => return None,
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

fn to_clipboard(data: Vec<u8>, mime: &str) -> Result<()> {
    // wl-copy reads the clip on stdin, then serves it in the background. Its
    // output goes nowhere, so the background copy can't hold our pipes open.
    match run(&["wl-copy", "--type", mime], data, false, Duration::from_secs(5)) {
        Some(_) => Ok(()),
        None => refuse("wl-copy couldn't copy it"),
    }
}

/// Pastes into the window you were in, the way Omarchy's Super+V does. The
/// next form is tried only when Hyprland says it didn't know the one before,
/// so nothing is pasted twice.
fn press_paste() -> Result<()> {
    std::thread::sleep(Duration::from_millis(150)); // the bar has to give the keyboard back first
    for command in [
        &["hyprctl", "dispatch", "o.universal_paste"][..],
        &["hyprctl", "dispatch", "hl.dsp.send_shortcut({ mods = \"SHIFT\", key = \"Insert\" })"],
        &["hyprctl", "dispatch", "sendshortcut", "SHIFT, Insert, activewindow"],
    ] {
        match hyprctl(command) {
            Dispatch::Done => return Ok(()),
            Dispatch::Unknown => {}
            Dispatch::Broken => break,
        }
    }
    refuse("It's copied, but couldn't be pasted for you")
}

enum Dispatch {
    Done,
    Unknown,
    Broken,
}

fn hyprctl(argv: &[&str]) -> Dispatch {
    // Too slow isn't the same as unknown: it may still paste, so no other form
    // is tried after it.
    let started = Instant::now();
    let limit = Duration::from_secs(2);
    match run(argv, Vec::new(), true, limit) {
        Some(out) => {
            let said = out.trim_ascii_start().to_ascii_lowercase();
            let unknown = ["error", "invalid", "unknown", "current config"].iter().any(|w| said.starts_with(w.as_bytes()));
            if unknown { Dispatch::Unknown } else { Dispatch::Done }
        }
        None if started.elapsed() >= limit => Dispatch::Broken,
        None => Dispatch::Unknown,
    }
}

/// The address to open when the text is a plain link, "" when it isn't.
fn safe_link(s: &[u8]) -> String {
    let s = strip(s);
    let bad = |c: u32| text::is_space(c) || is_unsafe(c) || c < 0x20 || (c < 0x80 && b"<>\"'`\\".contains(&(c as u8)));
    if text::len(s) > 2048 || points(s).any(|p| bad(p.0)) {
        return String::new();
    }
    let Ok(s) = std::str::from_utf8(s) else { return String::new() };
    let Some((scheme, rest)) = s.split_once(':') else { return String::new() };
    let scheme = scheme.to_ascii_lowercase();
    let good = match scheme.as_str() {
        "http" | "https" => rest.strip_prefix("//").is_some_and(is_web_address),
        "mailto" => is_mail_address(rest),
        _ => false,
    };
    if good { format!("{scheme}:{rest}") } else { String::new() }
}

/// host[:port][/…]: a plain host name, so no user name or password before an @.
fn is_web_address(s: &str) -> bool {
    let host_end = s.find(|c: char| !(c.is_ascii_alphanumeric() || c == '.' || c == '-')).unwrap_or(s.len());
    let (host, mut rest) = s.split_at(host_end);
    let alnum = |b: Option<&u8>| b.is_some_and(u8::is_ascii_alphanumeric);
    if host.len() > 253 || !alnum(host.as_bytes().first()) || !alnum(host.as_bytes().last()) {
        return false;
    }
    if let Some(port) = rest.strip_prefix(':') {
        let end = port.find(|c: char| !c.is_ascii_digit()).unwrap_or(port.len());
        if !(1..=5).contains(&end) {
            return false;
        }
        rest = &port[end..];
    }
    rest.is_empty() || rest.starts_with(['/', '?', '#'])
}

fn is_mail_address(s: &str) -> bool {
    s.split_once('@').is_some_and(|(name, host)| {
        (1..=64).contains(&name.len())
            && (1..=253).contains(&host.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"._+-".contains(&b))
            && host.bytes().all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b))
    })
}

/// Reindents JSON without rewriting its values, so numbers and strings stay
/// exactly as they were. Refuses anything that isn't valid JSON.
fn tidy(s: &[u8]) -> Result<Vec<u8>> {
    if text::len(s) > MAX_TIDY {
        return refuse("That JSON is too long to tidy");
    }
    if !matches!(json::parse_strict(s), Ok(Value::Array(_) | Value::Object(_))) {
        return refuse("That isn't valid JSON");
    }
    // It parsed, so quotes are paired and brackets match.
    let mut tokens: Vec<&[u8]> = Vec::new();
    let mut i = 0;
    while i < s.len() {
        let start = i;
        i += 1;
        match s[start] {
            b' ' | b'\t' | b'\n' | b'\r' => continue,
            b'"' => {
                while s[i] != b'"' {
                    i += if s[i] == b'\\' { 2 } else { 1 };
                }
                i += 1;
            }
            b'{' | b'}' | b'[' | b']' | b',' | b':' => {}
            _ => {
                while s.get(i).is_some_and(|b| !b" \t\n\r{}[],:\"".contains(b)) {
                    i += 1;
                }
            }
        }
        tokens.push(&s[start..i]);
    }
    let (mut out, mut size, mut depth) = (Vec::with_capacity(s.len() * 2), 0, 0usize);
    let newline = |out: &mut Vec<u8>, depth: usize| {
        out.push(b'\n');
        out.resize(out.len() + 2 * depth, b' ');
    };
    for (n, t) in tokens.iter().enumerate() {
        let before = out.len();
        match t[0] {
            b'{' | b'[' => {
                depth += 1;
                out.push(t[0]);
                if !matches!(tokens[n + 1][0], b'}' | b']') {
                    newline(&mut out, depth);
                }
            }
            b'}' | b']' => {
                depth -= 1;
                if !matches!(tokens[n - 1][0], b'{' | b'[') {
                    newline(&mut out, depth);
                }
                out.push(t[0]);
            }
            b',' => {
                out.push(b',');
                newline(&mut out, depth);
            }
            b':' => out.extend_from_slice(b": "),
            _ => out.extend_from_slice(t),
        }
        // Deep nesting turns a little text into a lot of indentation.
        size += text::len(&out[before..]);
        if depth > MAX_TIDY_DEPTH || size > MAX_TIDY_OUT {
            return refuse("That JSON is too deep or too long to tidy");
        }
    }
    Ok(out)
}

fn preview(entry: &Entry) -> Result<Vec<u8>> {
    let Some(s) = entry_text(entry) else { return refuse("Nothing to preview") };
    let start = points(s).find(|p| !text::is_space(p.0)).map(|p| p.0);
    let tidied = if start == Some('{' as u32) || start == Some('[' as u32) { tidy(s).ok() } else { None };
    let shown = tidied.as_deref().unwrap_or(s);
    let part = first(shown, PREVIEW_CHARS);
    let mut out = format!("{{\"key\":\"{}\",\"text\":", key_of(entry)).into_bytes();
    json::write_str(&mut out, &clean(part));
    let _ = write!(out, ",\"cut\":{},\"json\":{}}}", part.len() < shown.len(), tidied.is_some());
    Ok(out)
}

/// Starts xdg-open on its own, so it outlives this program.
fn detach(target: &OsStr) -> Result<()> {
    let mut c = Command::new("xdg-open");
    c.arg(target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    // SAFETY: setsid is async-signal-safe and touches no memory of ours.
    unsafe {
        c.pre_exec(|| {
            libc::setsid();
            Ok(())
        })
    };
    match c.spawn() {
        Ok(_) => Ok(()),
        Err(_) => refuse("xdg-open couldn't be started"),
    }
}

fn copy(entry: &Entry) -> Result<()> {
    if !is_image(entry) {
        return to_clipboard(scalar(entry_text(entry).unwrap_or_default()), TEXT_TYPE);
    }
    let mut data = Vec::new();
    match image_file(entry) {
        Some(image) if (&image.file).take(MAX_IMAGE_BYTES).read_to_end(&mut data).is_ok() => to_clipboard(data, mime_of(entry)),
        _ => refuse("That image is no longer there"),
    }
}

/// The folder a path is in, with "." and ".." worked out in the text alone.
fn folder_of(path: &[u8]) -> Vec<u8> {
    let mut parts: Vec<&[u8]> = Vec::new();
    for part in path.split(|b| *b == b'/') {
        match part {
            b"" | b"." => {}
            b".." => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    parts.pop();
    [b"/", parts.join(&b'/').as_slice()].concat()
}

fn show(entry: &Entry) -> Result<()> {
    if is_image(entry) {
        return match look(entry).and_then(|s| s.path) {
            Some(path) => detach(path.as_os_str()),
            None => refuse("That image can't be opened"),
        };
    }
    let s = entry_text(entry).unwrap_or_default();
    let link = safe_link(s);
    if !link.is_empty() {
        return detach(OsStr::new(&link));
    }
    // Files are never opened or run, only their folder is shown.
    let paths = file_paths(s);
    for path in &paths {
        let folder = folder_of(path);
        if Path::new(OsStr::from_bytes(&folder)).is_dir() {
            return detach(OsStr::from_bytes(&folder));
        }
    }
    refuse(if paths.is_empty() { "Nothing to open" } else { "That folder isn't there" })
}

fn act(action: &str, req: &Entry) -> Result<Vec<u8>> {
    if action == "unpin" {
        unpin(req.get("key").and_then(Value::str).unwrap_or_default())?;
        return Ok(Vec::new());
    }
    if let ("copy", Some(colour)) = (action, req.get("text").and_then(Value::str)) {
        if !(1..=MAX_COLOUR).contains(&text::len(colour)) || points(colour).any(|p| is_unsafe(p.0)) {
            return refuse("Bad request");
        }
        to_clipboard(colour.to_vec(), TEXT_TYPE)?;
        return Ok(Vec::new());
    }
    let entry = find(req)?;
    match action {
        "preview" => return preview(&entry),
        "pin" => pin(&entry)?,
        "open" => show(&entry)?,
        "tidy" => to_clipboard(scalar(&tidy(entry_text(&entry).unwrap_or_default())?), TEXT_TYPE)?,
        _ => {
            copy(&entry)?;
            if action == "paste" {
                press_paste()?;
            }
        }
    }
    Ok(Vec::new())
}

fn main() -> ExitCode {
    commandbar::quiet_panics("commandbar-clipboard");
    let args = commandbar::args();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = match args[..] {
        ["--version"] => Ok(concat!(env!("CARGO_PKG_VERSION"), "\n").into()),
        ["list"] => Ok(list("")),
        ["list", stamp] => Ok(list(stamp)),
        [action @ ("preview" | "paste" | "copy" | "open" | "tidy" | "pin" | "unpin")] => request().and_then(|r| act(action, &r)),
        _ => {
            eprintln!("usage: commandbar-clipboard list [STAMP] | preview|paste|copy|open|tidy|pin|unpin < request");
            return ExitCode::from(2);
        }
    };
    match out {
        Ok(out) if io::stdout().write_all(&out).is_ok() => std::process::exit(0), // nothing to tidy up
        Ok(_) => ExitCode::from(1),
        Err(Refused(why)) => {
            eprintln!("{why}");
            ExitCode::from(3)
        }
    }
}
