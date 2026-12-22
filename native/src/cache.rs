//! The Command Bar's cache files, read and written safely: bin/commandbar-cache
//! in Rust. The rules are the same:
//!   - only the files in LIMITS, each with its own size cap;
//!   - only in a cache directory that is a real directory, owned by the user,
//!     and not writable by group or others;
//!   - reads only a regular, owner-owned, single-link file, opened without
//!     following symlinks, and at most its cap long;
//!   - writes through a private 0600 temporary file in that directory, then
//!     renames it over the old file, refusing to replace anything that is not
//!     an owner-owned regular file. A .json file is written only if it parses.

use crate::json;
use std::ffi::CString;
use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

pub const LIMITS: [(&str, usize); 5] = [
    ("bookmarks.json", 8 * 1024 * 1024),
    ("clipboard-pins.json", 4 * 1024 * 1024),
    ("last-query", 4 * 1024),
    ("launches.json", 64 * 1024),
    ("rates.json", 256 * 1024),
];

#[derive(Debug)]
pub enum Error {
    /// Refused by one of the rules above.
    Unsafe(String),
    Io(io::Error),
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Io(e)
    }
}

fn refuse<T>(why: impl Into<String>) -> Result<T, Error> {
    Err(Error::Unsafe(why.into()))
}

pub fn limit(name: &str) -> Option<usize> {
    LIMITS.iter().find(|l| l.0 == name).map(|l| l.1)
}

pub fn dir() -> PathBuf {
    crate::home().join(".cache/omarchy-commandbar")
}

pub fn uid() -> u32 {
    // SAFETY: getuid has no arguments and can't fail.
    unsafe { libc::getuid() }
}

/// The cache directory, open. Files in it are reached through this descriptor,
/// so swapping the directory for another one after the check changes nothing.
pub struct Dir(File);

pub enum Lock {
    Shared,
    Exclusive,
}

impl Dir {
    pub fn open(path: &Path, lock: Lock) -> Result<Dir, Error> {
        if let Some(parent) = path.parent() {
            DirBuilder::new().recursive(true).mode(0o700).create(parent)?;
        }
        match DirBuilder::new().mode(0o700).create(path) {
            Err(e) if e.kind() != io::ErrorKind::AlreadyExists => return Err(e.into()),
            _ => {}
        }
        let f = OpenOptions::new().read(true).custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW).open(path)?;
        let st = f.metadata()?;
        if !st.is_dir() || st.uid() != uid() || st.mode() & 0o022 != 0 {
            return refuse("cache directory is not a private directory owned by you");
        }
        let how = if matches!(lock, Lock::Shared) { libc::LOCK_SH } else { libc::LOCK_EX };
        // SAFETY: the descriptor is open for as long as `f` lives.
        check(unsafe { libc::flock(f.as_raw_fd(), how) })?;
        Ok(Dir(f))
    }

    fn openat(&self, name: &str, flags: i32) -> io::Result<File> {
        let c = CString::new(name)?;
        let flags = flags | libc::O_NOFOLLOW | libc::O_CLOEXEC;
        // SAFETY: `c` ends in NUL, and the new descriptor is owned by the File alone.
        unsafe { Ok(File::from_raw_fd(check(libc::openat(self.0.as_raw_fd(), c.as_ptr(), flags, 0o600))?)) }
    }

    /// The file's content; empty when it's missing.
    pub fn read(&self, name: &str) -> Result<Vec<u8>, Error> {
        let limit = limit(name).expect("a known file");
        let f = match self.openat(name, libc::O_RDONLY | libc::O_NONBLOCK) {
            Ok(f) => f,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) if e.raw_os_error() == Some(libc::ELOOP) => return refuse(format!("{name} is a symlink")),
            Err(e) => return Err(e.into()),
        };
        let st = f.metadata()?;
        check_file(name, &st)?;
        let mut data = Vec::new();
        if st.len() <= limit as u64 {
            data.reserve_exact(st.len() as usize + 1);
            f.take(limit as u64 + 1).read_to_end(&mut data)?;
        }
        if st.len() > limit as u64 || data.len() > limit {
            return refuse(format!("{name} is larger than {limit} bytes"));
        }
        Ok(data)
    }

    pub fn write(&self, name: &str, data: &[u8]) -> Result<(), Error> {
        let limit = limit(name).expect("a known file");
        if data.len() > limit {
            return refuse(format!("refusing to write more than {limit} bytes to {name}"));
        }
        if name.ends_with(".json") && (std::str::from_utf8(data).is_err() || json::parse(data).is_err()) {
            return refuse(format!("refusing to write invalid JSON to {name}"));
        }
        // O_PATH looks at what is there, even a symlink, without opening it.
        match self.openat(name, libc::O_PATH) {
            Ok(f) => check_file(name, &f.metadata()?)?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        let tmp = format!(".{name}.{}.tmp", random_name()?);
        let f = self.openat(&tmp, libc::O_WRONLY | libc::O_CREAT | libc::O_EXCL)?;
        let done = self.fill(f, data, &tmp, name);
        if done.is_err() {
            if let Ok(c) = CString::new(tmp) {
                // SAFETY: `c` ends in NUL. Nothing to do if it fails.
                unsafe { libc::unlinkat(self.0.as_raw_fd(), c.as_ptr(), 0) };
            }
        }
        Ok(done?)
    }

    fn fill(&self, mut f: File, data: &[u8], tmp: &str, name: &str) -> io::Result<()> {
        f.set_permissions(std::os::unix::fs::PermissionsExt::from_mode(0o600))?;
        f.write_all(data)?;
        f.sync_all()?;
        let (from, to, fd) = (CString::new(tmp)?, CString::new(name)?, self.0.as_raw_fd());
        // SAFETY: both names end in NUL and the descriptor is open.
        check(unsafe { libc::renameat(fd, from.as_ptr(), fd, to.as_ptr()) })?;
        self.0.sync_all()
    }
}

fn check(r: i32) -> io::Result<i32> {
    if r < 0 { Err(io::Error::last_os_error()) } else { Ok(r) }
}

fn check_file(name: &str, st: &fs::Metadata) -> Result<(), Error> {
    if !st.is_file() || st.uid() != uid() || st.nlink() != 1 {
        return refuse(format!("{name} is not a regular file owned by you"));
    }
    Ok(())
}

/// Sixteen random hex digits from the kernel.
pub fn random_name() -> io::Result<String> {
    let mut b = [0u8; 8];
    // SAFETY: the kernel writes at most `b.len()` bytes into `b`.
    let n = unsafe { libc::getrandom(b.as_mut_ptr().cast(), b.len(), 0) };
    if n != b.len() as isize {
        return Err(io::Error::last_os_error());
    }
    Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}
