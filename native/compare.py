#!/usr/bin/env python3
"""Runs the Python and Rust helpers on the same random, awkward input and
compares what they answer, byte for byte.

    python3 native/compare.py [ROUNDS] [SEED]

Uses throwaway home folders. Exits 1 at any difference, and prints it.
"""

import json, os, random, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.realpath(__file__))
ROUNDS = int(sys.argv[1]) if len(sys.argv) > 1 else 150
rnd = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
PY = lambda n: ["python3", "-I", os.path.join(HERE, "../bin/commandbar-" + n)]
RS = lambda n: [os.path.join(HERE, "target/release/commandbar-" + n)]

ODD = ["\u202e", "\u2029", "\u061c", "\u2060", "\u200b", "\ufeff", "\u2028", "\u0085", "\x1b[31m", "\x00", "\x1c", "\r", "\r\n", "\n", "\t", "\u00a0", "\u3000",
       "é", "漢字", "🔥", "\U000e0041", "\ud83d", "\udc00", "\\", "\"", "'", "<", "%20", "%ff", "%C3%A9", "%zz", " ", "  "]
LINKS = ["https://", "http://", "HTTPS://", "mailto:", "javascript:", "file://", "file://localhost/", "example.com", "a.b", "-", ".", "@", ":80", ":123456",
         ":", "/", "?", "#", "x", "a@b.co", "?attach=/etc/passwd", "/tmp", "/tmp/a%20b", "/..", "/./", "//"]
JSONISH = ["{", "}", "[", "]", ",", ":", "\"a\"", "\"\\u00e9\"", "\"\\ud83d\"", "1", "-0", "1.50", "1e5", "01", "12345678901234567890", "true", "null", "NaN", " ", "\n", "Infinity", "\"a,b:{\""]


def json_value(depth):
    k = rnd.random()
    if depth and k < .3: return [json_value(depth - 1) for _ in range(rnd.randrange(4))]
    if depth and k < .6: return {text(1): json_value(depth - 1) for _ in range(rnd.randrange(4))}
    return rnd.choice([1, 1.5, None, True, 10**25, "a\"b\\", "é\u202e"])


def text(n=12):
    kind = rnd.random()
    if n > 1 and kind < .2: return json.dumps(json_value(4), ensure_ascii=rnd.random() < .5, indent=rnd.choice([None, 1]))
    pool = rnd.choice([ODD, LINKS, JSONISH, ODD + LINKS + ["word ", "file:///tmp/x\n"]])
    s = "".join(rnd.choice(pool) if rnd.random() < .7 else rnd.choice("ab c1") for _ in range(rnd.randrange(1, n + 1)))
    return s * rnd.choice([400, 9000]) if n > 1 and kind > .96 else s


def entry():
    k = rnd.random()
    if k < .75: return {"type": "text", "text": text()}
    if k < .8: return text()
    if k < .9: return {"type": "image", "mime": rnd.choice(["image/png", "image/svg+xml", "x", None]), "path": "/x/" + "a" * 64 + ".png"}
    return rnd.choice([None, 1, [], {}, {"type": "text"}, {"type": "text", "text": 5}, {"type": "x", "text": "y"}, {"type": "text", "text": "a", "b": [[{}]]}])


def run(cmd, args, env, data=b""):
    for f in ("wl-copy", "xdg-open"):
        for x in (".args", ".in"):
            try: os.unlink(env["STUBS"] + "/" + f + x)
            except OSError: pass
    r = subprocess.run(cmd + args, input=data, env=env, capture_output=True)
    if args[0] == "open" and r.returncode == 0:   # started, and left to run
        while not os.path.exists(env["STUBS"] + "/xdg-open.in"): pass
    seen = {}
    for f in ("wl-copy", "xdg-open"):
        for x in (".args", ".in"):
            p = env["STUBS"] + "/" + f + x
            if os.path.exists(p): seen[f + x] = open(p, "rb").read()
    return r.returncode, r.stdout, r.stderr if r.returncode == 3 else b"", seen


def same(what, a, b, data):
    global compared
    compared += 1
    if a == b: return
    print("DIFFERENT:", what, "\n  input ", repr(data)[:600], "\n  python", repr(a)[:900], "\n  rust  ", repr(b)[:900])
    sys.exit(1)


compared = 0
root = tempfile.mkdtemp(prefix="commandbar-compare-")
try:
    stubs = root + "/stubs"; os.mkdir(stubs)
    for n in ("wl-copy", "xdg-open"):
        with open(stubs + "/" + n, "w") as f: f.write('#!/bin/bash\nprintf "%s\\n" "$@" > "$STUBS/' + n + '.args"\ncat > "$STUBS/' + n + '.tmp"; mv "$STUBS/' + n + '.tmp" "$STUBS/' + n + '.in"\n')
        os.chmod(stubs + "/" + n, 0o755)
    env = {"HOME": root, "PATH": stubs + ":" + os.environ["PATH"], "STUBS": stubs, "LC_ALL": "C.UTF-8"}
    state = root + "/.local/state/omarchy"; os.makedirs(state)
    pins = root + "/.cache/omarchy-commandbar/clipboard-pins.json"

    for n in range(ROUNDS):
        entries = [entry() for _ in range(rnd.randrange(1, 40))]
        raw = json.dumps(entries, ensure_ascii=rnd.random() < .5).encode("utf-8", "surrogatepass")
        if rnd.random() < .1: raw = raw[:rnd.randrange(len(raw))] + rnd.choice([b"", b"\xff", b"]", b"\x01"]) + raw[len(raw) // 2:]
        open(state + "/clipboard-history.json", "wb").write(raw)
        a, b = run(PY("clipboard"), ["list"], env), run(RS("clipboard"), ["list"], env)
        same("list", a, b, raw)
        listed = json.loads(a[1])
        for e in rnd.sample(listed["entries"], min(3, len(listed["entries"]))) + listed["pins"][:1]:
            req = json.dumps({"key": e["key"], "pin": True} if e["i"] < 0 else {"key": e["key"], "i": e["i"]}).encode()
            for action in ("preview", rnd.choice(["copy", "open", "tidy"])):
                same(action, run(PY("clipboard"), [action], env, req), run(RS("clipboard"), [action], env, req), (action, e))
            action, after = "unpin" if e["i"] < 0 else "pin", []
            before = open(pins, "rb").read() if os.path.exists(pins) else None
            for c in (PY, RS):
                if before is not None: open(pins, "wb").write(before)
                elif os.path.exists(pins): os.unlink(pins)
                after.append((run(c("clipboard"), [action], env, req), open(pins, "rb").read() if os.path.exists(pins) else None))
            same(action, *after, e)
        bad = rnd.choice([text().encode("utf-8", "replace"), b"[]", b'{"key":5}', b'{"text":""}', b'{"key":"%s"}' % (b"a" * 20)])
        same("bad request", run(PY("clipboard"), ["copy"], env, bad), run(RS("clipboard"), ["copy"], env, bad), bad)
        for _ in range(3):   # what the cache accepts as JSON
            data = rnd.choice([text(), "".join(rnd.choice(JSONISH) for _ in range(rnd.randrange(1, 7)))]).encode("utf-8", "surrogatepass")
            w = [run(c("cache"), ["write", "launches.json"], env, data)[0] for c in (PY, RS)]
            same("cache write", *w, data)
            same("cache read", run(PY("cache"), ["read", "launches.json"], env), run(RS("cache"), ["read", "launches.json"], env), data)

    # bookmarks: random Chromium trees, desktop entries and Firefox profiles.ini
    brave = root + "/.config/BraveSoftware/Brave-Browser"; ff = root + "/.mozilla/firefox"; apps = root + "/.local/share/applications"
    for d in (brave + "/Default", brave + "/Profile 1", ff + "/p", apps): os.makedirs(d)
    import sqlite3
    con = sqlite3.connect(ff + "/p/places.sqlite")
    con.executescript("CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT); CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);")
    for i, f in enumerate(["menu", "toolbar", "unfiled", "mobile", "Mine", None]): con.execute("INSERT INTO moz_bookmarks VALUES (?,2,NULL,0,?,0)", (i + 1, f))
    for i in range(300):
        con.execute("INSERT INTO moz_places VALUES (?,?)", (i, rnd.choice(["https://", "http://", "HTTP://", "ftp://"]) + "e.com/" + str(i % 200)))
        con.execute("INSERT INTO moz_bookmarks VALUES (?,1,?,?,?,?)", (i + 100, i, rnd.randrange(1, 9), rnd.choice([None, "é" * 400, "t%d" % i]), rnd.randrange(50)))
    con.commit(); con.close()
    scalar = lambda s: s.encode("utf-8", "replace").decode()

    def node(depth):
        if depth and rnd.random() < .4: return {"type": "folder", "name": scalar(text(6)), "children": [node(depth - 1) for _ in range(rnd.randrange(5))]}
        return rnd.choice([{"type": "url", "name": scalar(text(6)), "url": rnd.choice(["https://", "HTTP://", "file://", ""]) + scalar(text(4))}] * 6 + [None, 3, {"type": "url", "name": None, "url": 7}, {"children": 4}, {"type": "url"}])

    def both(what, arg, data):
        cache = root + "/.cache/omarchy-commandbar/bookmarks.json"
        out = []
        for c in (PY, RS):
            if os.path.exists(cache): os.unlink(cache)
            out.append((run(c("bookmarks"), [arg], env), open(cache, "rb").read() if os.path.exists(cache) else None))
        same(what, *out, data)
        # and each reads what the other cached
        same(what + ", cached by Rust", run(PY("bookmarks"), [arg], env), out[0][0], data)

    for n in range(ROUNDS // 3):
        for p in ("Default", "Profile 1"):
            json.dump({"roots": {k: node(4) for k in ("bookmark_bar", "other", "synced")}}, open(brave + "/" + p + "/Bookmarks", "w"))
        json.dump(rnd.choice([{"profile": {"info_cache": {"Default": {"name": "Me"}, "Profile 1": {}}}}, {"profile": {"info_cache": {"Default": 3}}}, [], {}]), open(brave + "/Local State", "w"))
        both("Chromium", "brave-browser.desktop", n)
        ini = "".join(rnd.choice(["[Profile0]\n", "[Profile1]\n", "[General]\n", "[DEFAULT]\n", "Path=p\n", "Path = p\n", "IsRelative=1\n", "IsRelative=0\n", "Name=Me\n", "Name: You\n", "Default=1\n", "# x\n", "\n", " more\n", "odd\n", "path=q\n"]) for _ in range(rnd.randrange(2, 9)))
        open(ff + "/profiles.ini", "w").write(rnd.choice(["[Profile0]\nPath=p\n", ""]) + ini)
        both("Firefox", "firefox.desktop", open(ff + "/profiles.ini").read())
        line = " ".join(rnd.choice(["env", "/usr/bin/env", "-u", "-i", "A=1", "B='x y'", "brave-browser", "/opt/firefox", "\"vivaldi\"", "'open", "a\\ b", "%U", "chromium-stable"]) for _ in range(rnd.randrange(1, 6)))
        open(apps + "/w.desktop", "w").write("[Desktop Entry]\nExec=" + line + "\nExec=firefox\n")
        both("wrapper", "w.desktop", line)
    print("same answers in all %d comparisons" % compared)
finally:
    shutil.rmtree(root, ignore_errors=True)
