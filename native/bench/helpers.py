#!/usr/bin/env python3
"""Times bin/ (Python) against native/target/release (Rust) on the same made-up
data, and prints JSON. "tuned" is bin/ with tuned-python.patch: still Python,
loading less and writing the bookmarks in one go. Build first:
cargo build --release --examples --bins

    python3 native/bench/helpers.py [--cold] > results.json
"""
import json, os, random, shutil, sqlite3, struct, subprocess, sys, tempfile, zlib, hashlib

NATIVE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
MEASURE = NATIVE + "/target/release/examples/measure"
PY = lambda n, *flags: ["python3", *flags, NATIVE + "/../bin/commandbar-" + n]
TUNED = tempfile.mkdtemp(prefix="commandbar-tuned-")
shutil.copytree(NATIVE + "/../bin", TUNED + "/bin")
subprocess.run(["patch", "-s", "-p1", "-d", TUNED, "-i", NATIVE + "/bench/tuned-python.patch"], check=True)
RS = lambda n: [NATIVE + "/target/release/commandbar-" + n]
COLD = "--cold" in sys.argv
rnd = random.Random(7)
W = "invoice deploy github window colour theme shell kernel report meeting table river stone apple market query build".split()
words = lambda n: " ".join(rnd.choice(W) for _ in range(n))
root = tempfile.mkdtemp(prefix="commandbar-bench-")
os.environ.update(HOME=root, XDG_STATE_HOME="", XDG_CONFIG_HOME="", XDG_DATA_HOME="", XDG_DATA_DIRS=root)
state, brave, ff = root + "/.local/state/omarchy", root + "/.config/BraveSoftware/Brave-Browser/Default", root + "/.mozilla/firefox"
cache = root + "/.cache/omarchy-commandbar"
for d in (state + "/clipboard-images", brave, ff + "/p"): os.makedirs(d)
os.makedirs(cache, mode=0o700)


def quantile(v, q):
    v = sorted(v)
    return v[min(len(v) - 1, int(q * len(v)))]


results = []
def case(id, helper, args, rounds, stdin=None, flags=(), py=None, rs=None):
    cmd = [MEASURE, str(8 if COLD else rounds)] + (["--cold"] if COLD else []) + (["--stdin", stdin] if stdin else [])
    py = py or PY(helper, *flags) + args
    tuned = [a.replace(NATIVE + "/../bin/", TUNED + "/bin/") for a in py]
    out = subprocess.run(cmd + py + ["---"] + (rs or RS(helper) + args) + ["---"] + tuned, stdout=subprocess.PIPE, check=True).stdout
    row = {"id": id, "rounds": 8 if COLD else rounds}
    for name, line in zip(("python", "rust", "tuned"), out.splitlines()):
        r = json.loads(line)
        row[name] = {"median": quantile(r["ms"], .5), "p95": quantile(r["ms"], .95), "min": min(r["ms"]), "rssMb": round(quantile(r["rssKb"], .5) / 1024, 1)}
    results.append(row)
    print("%-26s python %7.2f (p95 %7.2f) %6.1f MB   rust %7.2f (p95 %7.2f) %6.1f MB   tuned %7.2f (p95 %7.2f) %6.1f MB" % (id, *(row[n][k] for n in ("python", "rust", "tuned") for k in ("median", "p95", "rssMb"))), file=sys.stderr)


def png(w, h, seed):
    chunk = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"tEXt", b"n\0%d" % seed) + chunk(b"IDAT", zlib.compress(b"\0" * (w * 3 + 1) * h)) + chunk(b"IEND", b"")


def history(entries):
    with open(state + "/clipboard-history.json", "w") as f: json.dump(entries, f)
    return os.path.getsize(f.name)


def typical(i):
    """Mostly links, one-liners and commands, some paragraphs, a few images."""
    k = i % 20
    if k < 6: return {"type": "text", "text": "https://%s.com/%s/%d" % (rnd.choice(W), words(3).replace(" ", "-"), i)}
    if k < 13: return {"type": "text", "text": words(rnd.randrange(2, 12)) + " %d" % i}
    if k < 18: return {"type": "text", "text": "\n".join(words(9) for _ in range(rnd.randrange(3, 30))) + " %d" % i}
    if k < 19: return {"type": "text", "text": "#%06x" % (i * 7919)}
    data = png(320, 200, i); path = state + "/clipboard-images/" + hashlib.sha256(data).hexdigest() + ".png"
    open(path, "wb").write(data)
    return {"type": "image", "mime": "image/png", "path": path}


try:
    N = 100
    # what starting alone costs
    case("start", None, [], N, py=["python3", "-I", "-c", "pass"], rs=["/bin/true"])

    open(root + "/q", "w").write("brave")
    case("cache write", "cache", ["write", "last-query"], N, stdin=root + "/q")
    case("cache read", "cache", ["read", "last-query"], N)

    sizes = {"typical": history([typical(i) for i in range(500)])}
    stamp = json.loads(subprocess.run(RS("clipboard") + ["list"], stdout=subprocess.PIPE).stdout)
    case("clip unchanged", "clipboard", ["list", stamp["stamp"]], N, flags=["-I"])
    case("clip list, typical", "clipboard", ["list"], N, flags=["-I"])
    long = next(e for e in stamp["entries"] if e.get("length", 0) > 2000 or e.get("length", 0) > 900)
    open(root + "/req", "w").write(json.dumps({"key": long["key"], "i": long["i"]}))
    case("clip preview, typical", "clipboard", ["preview"], N, stdin=root + "/req", flags=["-I"])
    sizes["large"] = history([{"type": "text", "text": ("entry %d " % i) * (20 if i % 3 else 6000)} for i in range(500)])
    case("clip list, large", "clipboard", ["list"], 40, flags=["-I"])
    sizes["huge"] = history([{"type": "text", "text": ("entry %d " % i) * 9500} for i in range(500)])
    case("clip list, 46 MB", "clipboard", ["list"], 12, flags=["-I"])

    def chromium(n):
        nodes = [{"type": "url", "id": str(i), "guid": "%032x" % i, "date_added": "133%014d" % i, "name": words(5), "url": "https://%s.com/%s/%d" % (rnd.choice(W), words(4).replace(" ", "-"), i)} for i in range(n)]
        json.dump({"roots": {"bookmark_bar": {"type": "folder", "name": "Bar", "children": [{"type": "folder", "name": words(1), "children": nodes[i:i + 25]} for i in range(0, n, 25)]}}}, open(brave + "/Bookmarks", "w"))
    def firefox(n):
        db = ff + "/p/places.sqlite"
        if os.path.exists(db): os.unlink(db)
        open(ff + "/profiles.ini", "w").write("[Profile0]\nName=p\nIsRelative=1\nPath=p\nDefault=1\n")
        con = sqlite3.connect(db)
        con.executescript("CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT); CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER); INSERT INTO moz_bookmarks VALUES (1,2,NULL,0,'toolbar',0);")
        con.executemany("INSERT INTO moz_places VALUES (?,?,?)", ((i, "https://%s.com/%d" % (W[i % 17], i), words(6)) for i in range(n * 20)))
        con.executemany("INSERT INTO moz_bookmarks VALUES (?,1,?,1,?,?)", ((i + 10, i, words(5), i) for i in range(n)))
        con.commit(); con.close()
        return os.path.getsize(db)
    fresh = ["sh", "-c", 'rm -f "$HOME/.cache/omarchy-commandbar/bookmarks.json"; exec "$@"', "_"]
    for n, name in ((300, "typical"), (20000, "20,000")):
        chromium(n)
        case("bookmarks cached, " + name, "bookmarks", ["brave-browser.desktop"], N if n < 1000 else 20)
        case("bookmarks read, " + name, None, [], N if n < 1000 else 12, py=fresh + PY("bookmarks") + ["brave-browser.desktop"], rs=fresh + RS("bookmarks") + ["brave-browser.desktop"])
    sizes["places"] = firefox(300)
    case("bookmarks read, Firefox", None, [], N, py=fresh + PY("bookmarks") + ["firefox.desktop"], rs=fresh + RS("bookmarks") + ["firefox.desktop"])
    json.dump({"cold": COLD, "sizes": sizes, "results": results}, sys.stdout, indent=1)
finally:
    shutil.rmtree(root, ignore_errors=True)
    shutil.rmtree(TUNED, ignore_errors=True)
