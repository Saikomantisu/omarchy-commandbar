# The bin/ helpers in Rust (an experiment)

`commandbar-cache`, `commandbar-clipboard` and `commandbar-bookmarks`, taking the same arguments and input as the Python ones in `bin/` and giving the same output, limits and refusals. Nothing here is needed: `services/Helpers.qml` uses these when they have been built and run on this machine, and the Python ones otherwise.

```sh
cargo build --release --manifest-path native/Cargo.toml   # then: omarchy restart shell
COMMANDBAR_NATIVE=native/target/release node tests/run.js  # the usual tests, on the Rust helpers
cargo test --release --manifest-path native/Cargo.toml     # text and JSON handling
python3 native/compare.py                                  # both on the same random input
```

Building needs `rust` and SQLite's headers (`sqlite` on Arch).

Two differences are on purpose. JSON nested more than 1,000 levels deep is refused (Python: about 10,000). A bookmark whose title holds half an emoji is listed with a `?` in its place; the Python helper stops there and the bar gets no bookmarks.

`bench/` holds what the timings came from: `helpers.py` for the helpers, `bar.py` for the bar's own JavaScript in Qt's engine (needs PySide6), and two patches that make the present code faster without Rust, `tuned-python.patch` and `tuned-bookmarks.patch`. `examples/search.rs` is the search in Rust, only for comparison.
