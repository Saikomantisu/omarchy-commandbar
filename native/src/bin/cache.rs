//! Usage: commandbar-cache read <name>    prints the file ("" if it's missing)
//!        commandbar-cache write <name>   replaces the file with stdin
//!
//! bin/commandbar-cache in Rust. What it refuses is in src/cache.rs.

use commandbar::cache::{self, Dir, Error, Lock};
use std::io::{self, Read, Write};
use std::process::ExitCode;

fn run(write: bool, name: &str, limit: usize) -> Result<(), Error> {
    // Read stdin before taking the lock, and never more than one byte past the cap.
    let mut data = Vec::new();
    if write {
        io::stdin().lock().take(limit as u64 + 1).read_to_end(&mut data)?;
    }
    let dir = Dir::open(&cache::dir(), Lock::Exclusive)?;
    if write {
        return dir.write(name, &data);
    }
    Ok(io::stdout().write_all(&dir.read(name)?)?)
}

fn main() -> ExitCode {
    commandbar::quiet_panics("commandbar-cache");
    let args = commandbar::args();
    let known = match &args[..] {
        [action, name] if action == "read" || action == "write" => cache::limit(name).map(|l| (action == "write", name, l)),
        _ => None,
    };
    let Some((write, name, limit)) = known else {
        eprintln!("usage: commandbar-cache read|write {}", cache::LIMITS.map(|l| l.0).join("|"));
        return ExitCode::from(2);
    };
    match run(write, name, limit) {
        Ok(()) => ExitCode::SUCCESS,
        Err(Error::Unsafe(why)) => {
            eprintln!("commandbar-cache: refusing: {why}");
            ExitCode::from(1)
        }
        Err(Error::Io(e)) => {
            eprintln!("commandbar-cache: {e}");
            ExitCode::from(1)
        }
    }
}
