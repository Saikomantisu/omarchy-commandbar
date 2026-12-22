//! Prints the default browser's bookmarks as JSON for the Command Bar:
//! bin/commandbar-bookmarks in Rust, with the same output, caps and cache file,
//! so either can use what the other cached.
//!
//! Chromium-family browsers keep a Bookmarks JSON file per profile;
//! Firefox-family ones keep them in places.sqlite, which is copied into a
//! private folder in the cache before reading, because the running browser
//! holds it locked, and removed straight after.
//!
//! Anything that goes wrong prints an empty list, so the bar carries on.
//!
//! Usage: commandbar-bookmarks [desktop id]

use commandbar::cache::{self, Dir, Lock};
use commandbar::json::{self, Value};
use commandbar::text::{self, first};
use std::collections::{HashMap, HashSet};
use std::fs::{self, DirBuilder, File};
use std::io::{self, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

const LIMIT: usize = 20000; // bookmarks, over all profiles
const TEXT_MAX: usize = 300; // characters in a title, folder or profile name
const URL_MAX: usize = 4096; // longer addresses are left out
const CHROMIUM_MAX: u64 = 32 * 1024 * 1024; // a profile's Bookmarks file
const STATE_MAX: u64 = 8 * 1024 * 1024; // Chromium's Local State
const INI_MAX: u64 = 1024 * 1024; // Firefox's profiles.ini
const PLACES_MAX: u64 = 256 * 1024 * 1024; // places.sqlite and its -wal; holds the history too
const OUTPUT_MAX: usize = 6 * 1024 * 1024; // the list as JSON; below bookmarks.json's cap
const CACHE_NAME: &str = "bookmarks.json";
const CACHE_VERSION: u32 = 2; // the same as the Python helper's, whose cache file this shares
const STALE_COPY: Duration = Duration::from_secs(600); // before a leftover places.sqlite copy is swept

/// Desktop id (without .desktop), name, profile root under ~/.config.
const CHROMIUM: [(&str, &str, &str); 18] = [
    ("brave-browser", "Brave", "BraveSoftware/Brave-Browser"),
    ("brave-browser-beta", "Brave Beta", "BraveSoftware/Brave-Browser-Beta"),
    ("brave-browser-nightly", "Brave Nightly", "BraveSoftware/Brave-Browser-Nightly"),
    ("brave-origin-beta", "Brave Origin", "BraveSoftware/Brave-Origin-Beta"),
    ("com.brave.Browser", "Brave", "BraveSoftware/Brave-Browser"),
    ("chromium", "Chromium", "chromium"),
    ("org.chromium.Chromium", "Chromium", "chromium"),
    ("google-chrome", "Chrome", "google-chrome"),
    ("google-chrome-beta", "Chrome Beta", "google-chrome-beta"),
    ("google-chrome-unstable", "Chrome Dev", "google-chrome-unstable"),
    ("com.google.Chrome", "Chrome", "google-chrome"),
    ("vivaldi", "Vivaldi", "vivaldi"),
    ("vivaldi-stable", "Vivaldi", "vivaldi"),
    ("vivaldi-snapshot", "Vivaldi Snapshot", "vivaldi-snapshot"),
    ("microsoft-edge", "Edge", "microsoft-edge"),
    ("microsoft-edge-beta", "Edge Beta", "microsoft-edge-beta"),
    ("microsoft-edge-dev", "Edge Dev", "microsoft-edge-dev"),
    ("helium", "Helium", "net.imput.helium"),
];
/// Desktop id, name, profile root under ~/.config, older one in the home
/// folder. The first root with a profiles.ini wins.
const FIREFOX: [(&str, &str, &str, &str); 10] = [
    ("firefox", "Firefox", "mozilla/firefox", ".mozilla/firefox"),
    ("firefox-developer-edition", "Firefox Developer Edition", "mozilla/firefox", ".mozilla/firefox"),
    ("firefox-nightly", "Firefox Nightly", "mozilla/firefox", ".mozilla/firefox"),
    ("org.mozilla.firefox", "Firefox", "mozilla/firefox", ".mozilla/firefox"),
    ("librewolf", "LibreWolf", "librewolf", ".librewolf"),
    ("zen", "Zen", "zen", ".zen"),
    ("zen-browser", "Zen", "zen", ".zen"),
    ("app.zen_browser.zen", "Zen", "zen", ".zen"),
    ("waterfox", "Waterfox", "waterfox", ".waterfox"),
    ("floorp", "Floorp", "floorp", ".floorp"),
];

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Chromium,
    Firefox,
}

struct Bookmark {
    title: Vec<u8>,
    url: Vec<u8>,
    folder: Vec<u8>,
    profile: Vec<u8>,
}

fn trim(s: &[u8]) -> Vec<u8> {
    first(s, TEXT_MAX).to_vec()
}

/// A JSON value where text is expected; anything else as Python would print it.
fn string(v: Option<&Value>) -> Vec<u8> {
    match v {
        None => Vec::new(),
        Some(Value::String(s)) => s.to_vec(),
        Some(Value::Null) => b"None".to_vec(),
        Some(Value::Bool(b)) => if *b { b"True".to_vec() } else { b"False".to_vec() },
        Some(Value::Number(n)) => n.to_vec(),
        Some(_) => Vec::new(),
    }
}

// ---------------------------------------------------------------- which browser

fn output_of(argv: &[&str]) -> Option<String> {
    let mut child = Command::new(argv[0]).args(&argv[1..]).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let mut pipe = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut out = Vec::new();
        let _ = pipe.read_to_end(&mut out);
        out
    });
    let end = Instant::now() + Duration::from_secs(3);
    while matches!(child.try_wait(), Ok(None)) {
        if Instant::now() > end {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    let out = String::from_utf8(reader.join().ok()?).ok()?;
    out.trim().lines().next().map(str::to_string)
}

fn default_browser() -> String {
    output_of(&["omarchy-cmd-default-browser"])
        .or_else(|| output_of(&["xdg-settings", "get", "default-web-browser"]))
        .unwrap_or_default()
}

/// The command a desktop entry runs, for wrappers like omarchy-browser.
fn exec_of(desktop_id: &str) -> String {
    let data = commandbar::env_path("XDG_DATA_HOME").unwrap_or_else(|| commandbar::home().join(".local/share"));
    let shared = std::env::var("XDG_DATA_DIRS").ok().filter(|v| !v.is_empty()).unwrap_or("/usr/local/share:/usr/share".into());
    for dir in std::iter::once(data).chain(shared.split(':').map(PathBuf::from)) {
        let Ok(entry) = fs::read(dir.join("applications").join(desktop_id)) else { continue };
        if let Some(exec) = String::from_utf8_lossy(&entry).lines().find_map(|l| l.strip_prefix("Exec=").map(command_of)) {
            return exec;
        }
    }
    String::new()
}

/// The program an Exec= line runs, past "env" and VAR=value words:
/// "env FOO=1 brave-browser %U" → "brave-browser".
fn command_of(exec_line: &str) -> String {
    let words = split_words(exec_line).unwrap_or_else(|| exec_line.split_whitespace().map(str::to_string).collect());
    let name = |w: &str| w.rsplit('/').next().unwrap_or_default().to_string();
    let mut words = words.iter().map(String::as_str).peekable();
    if words.peek().is_some_and(|w| name(w) == "env") {
        words.next();
        while let Some(option) = words.next_if(|w| w.starts_with('-')) {
            if matches!(option, "-u" | "--unset" | "-C" | "--chdir") {
                words.next();
            }
        }
    }
    while words.next_if(|w| w.contains('=') && !w.starts_with(['/', '='])).is_some() {}
    words.next().map(name).unwrap_or_default()
}

/// Splits a line into words as a shell does; None when a quote isn't closed.
fn split_words(s: &str) -> Option<Vec<String>> {
    let (mut out, mut word) = (Vec::new(), None::<String>);
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        match c {
            ' ' | '\t' | '\r' | '\n' => out.extend(word.take()),
            '\\' => word.get_or_insert_default().push(chars.next()?),
            '\'' | '"' => {
                let word = word.get_or_insert_default();
                loop {
                    match chars.next()? {
                        q if q == c => break,
                        '\\' if c == '"' => match chars.next()? {
                            e @ ('"' | '\\') => word.push(e),
                            e => word.extend(['\\', e]),
                        },
                        x => word.push(x),
                    }
                }
            }
            _ => word.get_or_insert_default().push(c),
        }
    }
    out.extend(word);
    Some(out)
}

/// Name, kind and profile root for a desktop id.
fn resolve(desktop_id: &str) -> Option<(&'static str, Kind, PathBuf)> {
    let config = commandbar::env_path("XDG_CONFIG_HOME").unwrap_or_else(|| commandbar::home().join(".config"));
    let key = desktop_id.strip_suffix(".desktop").unwrap_or(desktop_id);
    let mut candidates = vec![key.to_string(), key.to_lowercase()];
    let exec = exec_of(&format!("{key}.desktop"));
    if !exec.is_empty() {
        candidates.extend([exec.clone(), exec.to_lowercase(), exec.replace("-stable", "")]);
    }
    for k in &candidates {
        if let Some((_, name, root)) = CHROMIUM.iter().find(|b| b.0 == k) {
            return Some((name, Kind::Chromium, config.join(root)));
        }
        if let Some((_, name, xdg, legacy)) = FIREFOX.iter().find(|b| b.0 == k) {
            let roots = [config.join(xdg), commandbar::home().join(legacy)];
            let found = roots.iter().find(|r| r.join("profiles.ini").is_file()).unwrap_or(&roots[0]);
            return Some((name, Kind::Firefox, found.clone()));
        }
    }
    None
}

// ---------------------------------------------------------------- Chromium

/// (profile folder, path to its Bookmarks file), Default first.
fn chromium_profiles(root: &Path) -> Vec<(Vec<u8>, PathBuf)> {
    let mut names: Vec<_> = fs::read_dir(root).into_iter().flatten().flatten().map(|e| e.file_name()).collect();
    names.sort_by(|a, b| (a != "Default", a).cmp(&(b != "Default", b)));
    names
        .into_iter()
        .map(|n| (n.as_bytes().to_vec(), root.join(&n).join("Bookmarks")))
        .filter(|(_, path)| path.is_file())
        .collect()
}

/// The whole file; None when it's over `limit` bytes, having read no more than
/// one byte past it, or isn't UTF-8.
fn read_capped(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let mut data = Vec::new();
    File::open(path).ok()?.take(limit + 1).read_to_end(&mut data).ok()?;
    (data.len() as u64 <= limit && std::str::from_utf8(&data).is_ok()).then_some(data)
}

/// Profile folder → the name you gave it, from Local State.
fn profile_names(root: &Path) -> HashMap<Vec<u8>, Vec<u8>> {
    let read = || {
        let data = read_capped(&root.join("Local State"), STATE_MAX)?;
        let state = json::parse(&data).ok()?;
        let Value::Object(profiles) = state.get("profile")?.get("info_cache")? else { return None };
        profiles
            .iter()
            .map(|(k, v)| v.is_object().then(|| (k.to_vec(), v.get("name").map_or(k.to_vec(), |n| string(Some(n))))))
            .collect()
    };
    read().unwrap_or_default()
}

/// Hands each bookmark to `each` until it answers false.
fn chromium_bookmarks(root: &Path, each: &mut dyn FnMut(Bookmark) -> bool) {
    let names = profile_names(root);
    for (profile, path) in chromium_profiles(root) {
        let Some(data) = read_capped(&path, CHROMIUM_MAX) else { continue };
        let Ok(file) = json::parse(&data) else { continue };
        let Some(roots) = file.get("roots").filter(|r| r.is_object()) else { continue };
        let label = names.get(&profile).unwrap_or(&profile);
        for key in ["bookmark_bar", "other", "synced"] {
            let Some(node) = roots.get(key).filter(|n| n.is_object()) else { continue };
            // A stack of (node, folder), popped in the browser's order.
            let folder = if key == "bookmark_bar" { Vec::new() } else { trim(&string(node.get("name"))) };
            let mut stack = vec![(node, folder)];
            while let Some((node, folder)) = stack.pop() {
                let is = |node: &Value, kind: &[u8]| node.get("type").and_then(Value::str) == Some(kind);
                if is(node, b"url") {
                    let mark = Bookmark {
                        title: string(node.get("name")),
                        url: string(node.get("url")),
                        folder: folder.clone(),
                        profile: label.clone(),
                    };
                    if !each(mark) {
                        return;
                    }
                }
                for child in node.get("children").and_then(Value::array).unwrap_or_default().iter().rev().filter(|c| c.is_object()) {
                    let sub = if is(child, b"folder") {
                        let name = trim(&string(child.get("name")));
                        if folder.is_empty() { name } else { trim(&[&folder, &b" / "[..], &name].concat()) }
                    } else {
                        folder.clone()
                    };
                    stack.push((child, sub));
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Firefox

type Section = (String, Vec<(String, String)>);

/// An .ini file as Python's ConfigParser reads it; None for what it refuses.
fn parse_ini(text: &str) -> Option<Vec<Section>> {
    let mut out: Vec<Section> = Vec::new();
    let mut in_option = false;
    for line in text.lines() {
        let body = line.trim();
        if body.is_empty() || body.starts_with(['#', ';']) {
            continue;
        }
        if line.starts_with(char::is_whitespace) && in_option {
            let value = &mut out.last_mut()?.1.last_mut()?.1; // goes on from the line above
            value.push('\n');
            value.push_str(body);
            continue;
        }
        if let Some((name, _)) = body.strip_prefix('[').and_then(|b| b.rsplit_once(']')).filter(|n| !n.0.is_empty()) {
            if name != "DEFAULT" && out.iter().any(|s| s.0 == name) {
                return None;
            }
            out.push((name.to_string(), Vec::new()));
            in_option = false;
            continue;
        }
        let (key, value) = body.split_once(['=', ':'])?;
        let (key, options) = (key.trim().to_lowercase(), &mut out.last_mut()?.1);
        if key.is_empty() || options.iter().any(|o| o.0 == key) {
            return None;
        }
        options.push((key, value.trim().to_string()));
        in_option = true;
    }
    Some(out)
}

/// (name, folder) of each profile, the default one first.
fn firefox_profiles(root: &Path) -> Vec<(String, PathBuf)> {
    let ini = read_capped(&root.join("profiles.ini"), INI_MAX).and_then(|d| parse_ini(&String::from_utf8(d).ok()?)).unwrap_or_default();
    let get = |section: &Section, key: &str| {
        let defaults = ini.iter().filter(|s| s.0 == "DEFAULT");
        std::iter::once(section).chain(defaults).flat_map(|s| &s.1).find(|o| o.0 == key).map(|o| o.1.clone())
    };
    let mut found: Vec<(bool, String, PathBuf)> = Vec::new();
    for section in ini.iter().filter(|s| s.0.starts_with("Profile")) {
        let Some(path) = get(section, "path").filter(|p| !p.is_empty()) else { continue };
        let relative = get(section, "isrelative").is_none_or(|v| v == "1");
        let folder = if relative { root.join(&path) } else { PathBuf::from(&path) };
        let base = path.rsplit('/').next().unwrap_or_default().to_string();
        found.push((get(section, "default").as_deref() != Some("1"), get(section, "name").unwrap_or(base), folder));
    }
    found.sort();
    found.into_iter().map(|(_, name, path)| (name, path)).collect()
}

/// Removes places.sqlite copies left behind by a run that was killed.
fn sweep_copies() {
    for entry in fs::read_dir(cache::dir()).into_iter().flatten().flatten() {
        // metadata() of a DirEntry doesn't follow symlinks, so a link is never a folder here.
        let stale = entry.metadata().is_ok_and(|st| {
            let age = st.modified().ok().and_then(|m| SystemTime::now().duration_since(m).ok());
            st.is_dir() && age.is_some_and(|a| a > STALE_COPY)
        });
        if stale && entry.file_name().as_bytes().starts_with(b"places-") {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

/// A private folder in the cache, removed when it goes out of scope.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> io::Result<Scratch> {
        DirBuilder::new().recursive(true).mode(0o700).create(cache::dir())?;
        let path = cache::dir().join(format!("places-{}", cache::random_name()?));
        DirBuilder::new().mode(0o700).create(&path)?;
        Ok(Scratch(path))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn wal(db: &Path) -> PathBuf {
    let mut p = db.as_os_str().to_owned();
    p.push("-wal");
    p.into()
}

/// Copies places.sqlite and its -wal file, at most PLACES_MAX bytes together.
/// Bytes are counted while copying too, as the browser may still be writing.
fn copy_places(db: &Path, folder: &Path) -> Option<()> {
    let to = folder.join("places.sqlite");
    let files: Vec<_> = [(db.to_path_buf(), to.clone()), (wal(db), wal(&to))].into_iter().filter(|f| f.0.is_file()).collect();
    if files.iter().map(|f| fs::metadata(&f.0).map_or(0, |m| m.len())).sum::<u64>() > PLACES_MAX {
        return None;
    }
    let mut left = PLACES_MAX;
    for (from, to) in files {
        let copied = io::copy(&mut File::open(from).ok()?.take(left + 1), &mut File::create(to).ok()?).ok()?;
        left = left.checked_sub(copied)?;
    }
    Some(())
}

/// Hands each bookmark to `each` until it answers false.
fn firefox_bookmarks(root: &Path, each: &mut dyn FnMut(Bookmark) -> bool) {
    sweep_copies();
    for (label, profile) in firefox_profiles(root) {
        let db = profile.join("places.sqlite");
        if !db.is_file() {
            continue;
        }
        let Ok(scratch) = Scratch::new() else { continue };
        // An unreadable one is left there, and the next profile is tried.
        if copy_places(&db, &scratch.0).is_some() && !read_places(&scratch.0.join("places.sqlite"), &label, each).unwrap_or(true) {
            return;
        }
    }
}

/// Whether to go on to the next profile.
fn read_places(db: &Path, label: &str, each: &mut dyn FnMut(Bookmark) -> bool) -> rusqlite::Result<bool> {
    let con = rusqlite::Connection::open(db)?;
    let mut query = con.prepare(
        "SELECT substr(b.title, 1, ?1), p.url, substr(COALESCE(f.title, ''), 1, ?1)
         FROM moz_bookmarks b
         JOIN moz_places p ON p.id = b.fk
         LEFT JOIN moz_bookmarks f ON f.id = b.parent
         WHERE b.type = 1
           AND (p.url LIKE 'http://%' OR p.url LIKE 'https://%')
           AND length(p.url) <= ?2
         ORDER BY b.dateAdded
         LIMIT ?3",
    )?;
    let mut rows = query.query([TEXT_MAX, URL_MAX, LIMIT])?;
    while let Some(row) = rows.next()? {
        let text = |n| row.get::<_, Option<String>>(n).map(Option::unwrap_or_default);
        let folder = match text(2)?.as_str() {
            "menu" => "Bookmarks Menu".into(),
            "toolbar" => String::new(),
            "unfiled" => "Other Bookmarks".into(),
            "mobile" => "Mobile Bookmarks".into(),
            other => other.to_string(),
        };
        let mark = Bookmark { title: text(0)?.into(), url: text(1)?.into(), folder: folder.into(), profile: label.into() };
        if !each(mark) {
            return Ok(false);
        }
    }
    Ok(true)
}

// ---------------------------------------------------------------- the cache

/// Which files the bookmarks are read from, with their size and change time,
/// as the JSON the cached list is kept under.
fn cache_key(desktop_id: &str, kind: Kind, root: &Path) -> Vec<u8> {
    let mut paths = Vec::new();
    if kind == Kind::Chromium {
        paths.push(root.join("Local State"));
        paths.extend(chromium_profiles(root).into_iter().map(|p| p.1));
    } else {
        paths.push(root.join("profiles.ini"));
        for (_, profile) in firefox_profiles(root) {
            let db = profile.join("places.sqlite");
            paths.extend([db.clone(), wal(&db)]);
        }
    }
    let mut out = format!("{{\"v\": {CACHE_VERSION}, \"browser\": ").into_bytes();
    json::write_str(&mut out, desktop_id.as_bytes());
    out.extend_from_slice(b", \"files\": [");
    for (n, path) in paths.iter().enumerate() {
        out.extend_from_slice(if n > 0 { b", [" } else { b"[" });
        json::write_str(&mut out, path.as_os_str().as_bytes());
        let _ = match fs::metadata(path) {
            // The time is a string: it's too big for JavaScript's numbers.
            Ok(st) => write!(out, ", \"{}\", {}]", st.mtime() as i128 * 1_000_000_000 + st.mtime_nsec() as i128, st.size()),
            Err(_) => write!(out, ", null, null]"),
        };
    }
    out.extend_from_slice(b"]}");
    out
}

/// The cached list for `key`, as JSON.
fn cached(key: &[u8]) -> Option<Vec<u8>> {
    let data = Dir::open(&cache::dir(), Lock::Shared).ok()?.read(CACHE_NAME).ok()?;
    std::str::from_utf8(&data).ok()?;
    let saved = json::parse(&data).ok()?;
    let result = saved.get("result").filter(|r| r.is_object())?;
    if *saved.get("key")? != json::parse(key).ok()? {
        return None;
    }
    let mut out = Vec::with_capacity(data.len());
    json::write(&mut out, result);
    Some(out)
}

fn store(key: &[u8], result: &[u8]) {
    let data = [b"{\"key\": ", key, b", \"result\": ", result, b"}"].concat();
    // Too big or not writable: the browser's files are read again next time.
    let _ = Dir::open(&cache::dir(), Lock::Exclusive).and_then(|d| d.write(CACHE_NAME, &data));
}

/// The http(s) bookmarks, each address once, up to LIMIT of them and
/// OUTPUT_MAX bytes of JSON.
fn read(kind: Kind, root: &Path) -> Vec<u8> {
    let (mut out, mut one, mut count, mut size) = (Vec::new(), Vec::new(), 0, 0);
    let mut seen: HashSet<Vec<u8>> = HashSet::new();
    let mut each = |b: Bookmark| {
        let web = [&b"http://"[..], b"https://"].iter().any(|s| b.url.get(..s.len()).is_some_and(|u| u.eq_ignore_ascii_case(s)));
        if !web || seen.contains(&b.url) || text::len(&b.url) > URL_MAX {
            return true;
        }
        one.clear();
        for (name, value) in [("{\"title\": ", first(&b.title, TEXT_MAX)), (", \"url\": ", &b.url), (", \"folder\": ", first(&b.folder, TEXT_MAX)), (", \"profile\": ", first(&b.profile, TEXT_MAX))] {
            one.extend_from_slice(name.as_bytes());
            json::write_str(&mut one, value);
        }
        one.push(b'}');
        size += one.len() + 2; // ", "
        if size > OUTPUT_MAX {
            return false;
        }
        if count > 0 {
            out.extend_from_slice(b", ");
        }
        out.extend_from_slice(&one);
        seen.insert(b.url);
        count += 1;
        count < LIMIT
    };
    match kind {
        Kind::Chromium => chromium_bookmarks(root, &mut each),
        Kind::Firefox => firefox_bookmarks(root, &mut each),
    }
    out
}

fn result(desktop_id: &str, name: &str, bookmarks: &[u8]) -> Vec<u8> {
    let mut out = b"{\"browser\": ".to_vec();
    json::write_str(&mut out, desktop_id.as_bytes());
    out.extend_from_slice(b", \"name\": ");
    json::write_str(&mut out, name.as_bytes());
    out.extend_from_slice(b", \"bookmarks\": [");
    out.extend_from_slice(bookmarks);
    out.extend_from_slice(b"]}");
    out
}

fn bookmarks(desktop_id: &str) -> Vec<u8> {
    let Some((name, kind, root)) = resolve(desktop_id) else { return result(desktop_id, "", b"") };
    let key = cache_key(desktop_id, kind, &root);
    cached(&key).unwrap_or_else(|| {
        let out = result(desktop_id, name, &read(kind, &root));
        store(&key, &out);
        out
    })
}

fn main() {
    commandbar::quiet_panics("commandbar-bookmarks");
    let desktop_id = commandbar::args().into_iter().next().filter(|a| !a.is_empty()).unwrap_or_else(default_browser);
    let _ = io::stdout().write_all(&bookmarks(&desktop_id));
}
