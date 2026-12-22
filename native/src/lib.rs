//! What the three helpers share: JSON and text as Python's helpers treat them,
//! and the cache folder's safe reads and writes.

pub mod cache;
pub mod json;
pub mod text;

/// A panic's message can quote what was being read, so only the fact that it
/// happened is printed. The Python helpers print only the kind of exception.
pub fn quiet_panics(name: &'static str) {
    std::panic::set_hook(Box::new(move |_| {
        eprintln!("{name}: crashed");
        std::process::exit(1);
    }));
}

/// The home folder: $HOME, or the one in the password file.
pub fn home() -> std::path::PathBuf {
    #[allow(deprecated)]
    std::env::home_dir().unwrap_or_default()
}

/// An environment variable, with an empty one counting as unset.
pub fn env_path(name: &str) -> Option<std::path::PathBuf> {
    std::env::var_os(name).filter(|v| !v.is_empty()).map(Into::into)
}

/// The arguments after the program's name.
pub fn args() -> Vec<String> {
    std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect()
}
