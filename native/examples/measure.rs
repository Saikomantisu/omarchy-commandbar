//! Times programs the way the bar runs them: started fresh, stdout read to the
//! end, then waited for. Commands take turns, so a slow moment on the machine
//! hits them all.
//!
//!   measure ROUNDS [--cold] [--stdin FILE] CMD… [--- CMD…]
//!
//! Prints a JSON line per command: { "ms": [every run], "rssKb": [every run] }.
//! --cold empties the page cache before each run (needs root).
//!
//! In Rust and not Python because a child's peak memory counts what its parent
//! had at the moment it was started.
use std::process::{Command, Stdio};
use std::time::Instant;

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let rounds: usize = args.remove(0).parse().expect("ROUNDS");
    let cold = args[0] == "--cold";
    if cold {
        args.remove(0);
    }
    let stdin = (args[0] == "--stdin").then(|| {
        args.remove(0);
        args.remove(0)
    });
    let commands: Vec<&[String]> = args.split(|a| a == "---").collect();
    let mut runs = vec![(Vec::new(), Vec::new()); commands.len()];
    let warm = if cold { 0 } else { 3 }; // rounds not counted
    for round in 0..rounds + warm {
        for (n, c) in commands.iter().enumerate() {
            let input = stdin.as_ref().map_or(Stdio::null(), |f| std::fs::File::open(f).unwrap().into());
            if cold {
                std::fs::write("/proc/sys/vm/drop_caches", "3").expect("root");
            }
            let start = Instant::now();
            #[allow(clippy::zombie_processes)] // waited for with wait4, for its memory
            let mut child = Command::new(&c[0]).args(&c[1..]).stdin(input).stdout(Stdio::piped()).spawn().unwrap();
            std::io::copy(&mut child.stdout.take().unwrap(), &mut std::io::sink()).unwrap();
            let (mut status, mut usage) = (0, unsafe { std::mem::zeroed::<libc::rusage>() });
            unsafe { libc::wait4(child.id() as i32, &mut status, 0, &mut usage) };
            let ms = start.elapsed().as_secs_f64() * 1000.0;
            assert_eq!(status, 0, "{c:?}");
            if round >= warm {
                runs[n].0.push((ms * 1000.0).round() / 1000.0);
                runs[n].1.push(usage.ru_maxrss);
            }
        }
    }
    for (ms, rss) in runs {
        println!("{{\"ms\":{ms:?},\"rssKb\":{rss:?}}}");
    }
}
