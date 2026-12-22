#!/usr/bin/env python3
"""What the bar itself spends, in Qt's own JavaScript engine, and what changes
when the helpers behind it are the Rust ones. Prints JSON.

    PYTHONPATH=<folder with PySide6> python3 native/bench/bar.py > bar.json

Runs the plugin's real services/*.qml and lib/Engine.js with small stand-ins
for Quickshell's Process, StdioCollector and Quickshell.env. No window: drawing
isn't timed here.
"""
import atexit, json, os, random, shutil, subprocess, sys, tempfile, time
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import Property, QObject, QProcess, QProcessEnvironment, QUrl, Signal, Slot
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import ListProperty, QQmlComponent, QQmlEngine, QJSValue, qmlRegisterType, qmlRegisterSingletonInstance

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__))))
atexit.register(lambda: os.path.exists(TUNED) and os.unlink(TUNED))
SEARCH = REPO + "/native/target/release/examples/search"
root = tempfile.mkdtemp(prefix="commandbar-bar-")
os.environ.update(HOME=root, XDG_STATE_HOME="", XDG_CONFIG_HOME="", XDG_DATA_HOME="", XDG_DATA_DIRS=root)


class Collector(QObject):
    streamFinished = Signal()
    textChanged = Signal()
    def __init__(self, parent=None): super().__init__(parent); self._text = ""; self._wait = False
    def finish(self, data): self._text = data; self.textChanged.emit(); self.streamFinished.emit()
    text = Property(str, lambda s: s._text, notify=textChanged)
    waitForEnd = Property(bool, lambda s: s._wait, lambda s, v: setattr(s, "_wait", v))


class Process(QObject):
    exited = Signal(int, arguments=["exitCode"])
    started = Signal()
    changed = Signal()
    keep = []
    def __init__(self, parent=None):
        super().__init__(parent)
        self._command, self._stdin, self._out, self._err, self._on, self._env = [], False, None, None, False, None
        self.p = QProcess(self); Process.keep.append(self)
        self.p.started.connect(lambda: self.started.emit())
        self.p.finished.connect(lambda code, _: self.done(code))
    def done(self, code):
        self._on = False
        for c, data in ((self._out, self.p.readAllStandardOutput()), (self._err, self.p.readAllStandardError())):
            if c is not None: c.finish(bytes(data).decode("utf-8", "replace"))
        self.changed.emit(); self.exited.emit(code)
    def set_command(self, v): self._command = [str(x) for x in (v.toVariant() if isinstance(v, QJSValue) else v)]
    def set_running(self, v):
        if v and not self._on and self._command:
            self._on = True; self.p.start(self._command[0], self._command[1:])
            if not self._stdin: self.p.closeWriteChannel()
    def set_stdin(self, v):
        if self._stdin and not v: self.p.closeWriteChannel()
        self._stdin = v
    @Slot(str)
    def write(self, s): self.p.write(s.encode())
    command = Property("QVariant", lambda s: s._command, set_command, notify=changed)
    running = Property(bool, lambda s: s._on, set_running, notify=changed)
    stdinEnabled = Property(bool, lambda s: s._stdin, set_stdin, notify=changed)
    stdout = Property(QObject, lambda s: s._out, lambda s, v: setattr(s, "_out", v), notify=changed)
    stderr = Property(QObject, lambda s: s._err, lambda s, v: setattr(s, "_err", v), notify=changed)


class Quickshell(QObject):
    @Slot(str, result=str)
    def env(self, n): return os.environ.get(n, "")
    @Slot("QVariant")
    def execDetached(self, c): pass


TUNED = REPO + "/providers/bookmarks-tuned.js"   # beside the real one, for its imports; removed at the end
shutil.copy(REPO + "/providers/bookmarks.js", TUNED)
subprocess.run(["patch", "-s", TUNED, "-i", REPO + "/native/bench/tuned-bookmarks.patch"], check=True)
QML = b"""
import QtQuick
import "services"
import "lib/Engine.js" as Engine
import "lib/Clip.js" as Clip
import "providers/bookmarks.js" as Marks
import "%s" as Tuned
Item {
  id: t
  property bool useRust: false
  property var config: ({})
  property var emojis: []
  signal clips(); signal marks(); signal previewed(); signal wrote()
  Helpers { id: h; pluginDir: "%s" }
  QtObject { id: pick; function command(n, f) { return t.useRust ? [h.built + n] : ["python3"].concat(f || [], h.pluginDir + "/bin/" + n) } }
  Clipboard { id: c; helpers: pick; onUpdated: t.clips(); onPreviewChanged: if (c.preview) t.previewed() }
  Bookmarks { id: b; helpers: pick; onUpdated: t.marks() }
  CacheFiles { id: f; helpers: pick }
  function ready() { return h.useRust }
  function probe() { return h.command("commandbar-cache")[0].split("/").pop() }
  function setup(cfg, emo) { t.config = Engine.parseJsonc(cfg); t.emojis = JSON.parse(emo) }
  function refreshClips() { c.refresh() }
  function forget() { c.forgetPreview(); c.wanted = "" }
  function previewLong() { for (var i = 0; i < c.history.entries.length; i++) if (!c.history.entries[i].complete) { c.select(c.history.entries[i]); return true } return false }
  function refreshMarks() { b.lastText = ""; b.refresh() }
  function readQuery() { f.read("last-query", function(x) { t.wrote() }) }
  function services() { return { emojis: t.emojis, clipboard: c.history, clipFilter: "all", bookmarks: b.list, browserName: b.browserName, home: "/home/u", apps: [], windows: [] } }
  // Mean milliseconds of a key, and what it found.
  function key(q, n) { var s = services(), r, t0 = Date.now(); for (var i = 0; i < n; i++) r = Engine.run(q, t.config, s); return JSON.stringify({ ms: (Date.now() - t0) / n, rows: r.length }) }
  function searchData() { return JSON.stringify({ clips: c.history.entries.map(function(e) { return e.search }),
    bookmarks: b.list.map(function(m) { return [m.title, String(m.url).replace(/^https?:\\/\\//i, "").replace(/^www\\./i, "").replace(/\\/$/, ""), m.folder] }) }) }
  function titles(q) { return JSON.stringify(Engine.run(q, t.config, services()).map(function(r) { return r.clip ? r.clip.i : r.copy })) }
  // Only the bookmark search, as it is and tuned: { now, tuned, same }.
  function marksKey(q, n) {
    function time(m) { var r, t0 = Date.now(); for (var i = 0; i < n; i++) r = m.search(q, b.list, 20); return { ms: (Date.now() - t0) / n, r: r.map(function(h) { return h.i + ":" + h.r.toFixed(9) }).join() } }
    var a = time(Marks), z = time(Tuned)
    return JSON.stringify({ now: a.ms, tuned: z.ms, same: a.r === z.r })
  }
  function urls() { return JSON.stringify(b.list.map(function(m) { return m.url })) }
}
""" % (TUNED.encode(), REPO.encode())

app = QGuiApplication([])
qmlRegisterType(Process, "Quickshell.Io", 1, 0, "Process")
qmlRegisterType(Collector, "Quickshell.Io", 1, 0, "StdioCollector")
qs = Quickshell(); qmlRegisterSingletonInstance(Quickshell, "Quickshell", 1, 0, "Quickshell", qs)
engine = QQmlEngine()
component = QQmlComponent(engine)
component.setData(QML, QUrl.fromLocalFile(REPO + "/bench.qml"))
bar = component.create()
if bar is None: sys.exit("\n".join(e.toString() for e in component.errors()))


def until(signal, start, limit=20):
    """Milliseconds from `start` being called to the signal."""
    got = []
    slot = lambda *a: got.append(time.perf_counter())
    signal.connect(slot)
    t0 = time.perf_counter(); start()
    while not got and time.perf_counter() - t0 < limit: app.processEvents()
    signal.disconnect(slot)
    if not got: sys.exit("timed out")
    return (got[0] - t0) * 1000


def stats(v):
    v = sorted(v)
    return {"median": round(v[len(v) // 2], 2), "p95": round(v[int(len(v) * .95)], 2), "rounds": len(v)}


rnd = random.Random(7)
W = "invoice deploy github window colour theme shell kernel report meeting table river stone apple market query build".split()
words = lambda n: " ".join(rnd.choice(W) for _ in range(n))
state, brave = root + "/.local/state/omarchy", root + "/.config/BraveSoftware/Brave-Browser/Default"
os.makedirs(state); os.makedirs(brave)
os.makedirs(root + "/bin"); open(root + "/bin/omarchy-cmd-default-browser", "w").write("#!/bin/sh\necho brave-browser.desktop\n"); os.chmod(root + "/bin/omarchy-cmd-default-browser", 0o755)
os.environ["PATH"] = root + "/bin:" + os.environ["PATH"]
clips = [{"type": "text", "text": words(rnd.choice([3, 5, 8, 40, 200, 500])) + " %d" % i} for i in range(500)]


def save_clips():
    clips.insert(0, {"type": "text", "text": words(6) + str(rnd.random())}); clips.pop()
    json.dump(clips, open(state + "/clipboard-history.json", "w"))


def save_marks(n):
    nodes = [{"type": "url", "name": words(5), "url": "https://%s.com/%s/%d" % (rnd.choice(W), words(3).replace(" ", "-"), i)} for i in range(n)]
    json.dump({"roots": {"bookmark_bar": {"type": "folder", "children": [{"type": "folder", "name": words(1), "children": nodes[i:i + 25]} for i in range(0, n, 25)]}}}, open(brave + "/Bookmarks", "w"))


out = {"waits": {}, "keys": {}, "rust": {}}
try:
    deadline = time.time() + 5
    while not bar.ready() and time.time() < deadline: app.processEvents()
    out["helpersFoundRust"] = bool(bar.ready())
    out["command"] = bar.probe()
    bar.setup(open(REPO + "/config.default.json").read(), open("/usr/share/omarchy/shell/plugins/emojis/emojis.json").read())
    save_clips(); save_marks(300)
    waits = {k: {"python": [], "rust": []} for k in ("new copy shown", "long clip previewed", "bookmarks ready", "last query read")}
    for n in range(32):
        for side in ("python", "rust"):
            bar.setProperty("useRust", side == "rust")
            save_clips()
            r = {"new copy shown": until(bar.clips, bar.refreshClips)}
            bar.forget(); r["long clip previewed"] = until(bar.previewed, bar.previewLong)
            r["bookmarks ready"] = until(bar.marks, bar.refreshMarks)
            r["last query read"] = until(bar.wrote, bar.readQuery)
            if n >= 2:
                for k in r: waits[k][side].append(r[k])
    out["waits"] = {k: {s: stats(v) for s, v in w.items()} for k, w in waits.items()}

    def keys(tag, queries, n):
        for q in queries:
            for _ in range(5): bar.key(q, 1)
            runs = [json.loads(bar.key(q, n)) for _ in range(9)]
            out["keys"][tag + q] = {"ms": sorted(r["ms"] for r in runs)[4], "rows": runs[0]["rows"]}
    keys("", ["v ", "v report riv", "v rep", "report", "b report", "b gh iss", "12*8 + 15%"], 20)

    def rust(tag, queries):
        """The same searches asked of a running Rust program, through QProcess."""
        data = root + "/data.json"; open(data, "w").write(bar.searchData())
        p = QProcess(); p.start(SEARCH, [data]); p.waitForStarted()
        def ask(q):
            t0 = time.perf_counter(); p.write((q + "\n").encode())
            while not p.canReadLine(): p.waitForReadyRead(5000)
            line = bytes(p.readLine()); return (time.perf_counter() - t0) * 1000, json.loads(line)
        ask("c x")
        urls = json.loads(bar.urls())
        for q in queries:
            a = [ask(q) for _ in range(40)]
            hits, js = a[0][1], json.loads(bar.titles(q.replace("c ", "v ", 1)))
            same = [i for i, _ in hits] == js if q[0] == "c" else [urls[i] for i, _ in hits] == js
            out["rust"][tag + q] = dict(stats([x[0] for x in a]), rows=len(hits), sameAsJs=same)
        p.closeWriteChannel(); p.waitForFinished()
    rust("", ["c report riv", "c rep"])

    # bookmark search as the list grows: in JavaScript, tuned, and in Rust
    out["bookmarks"] = {}
    for n in (300, 2000, 5000, 20000):
        save_marks(n); until(bar.marks, bar.refreshMarks)
        for q in ("report", "gh iss"):
            times = max(1, 3000 // n)
            bar.marksKey(q, times)
            runs = [json.loads(bar.marksKey(q, times)) for _ in range(9)]
            rust("%d " % n, ["b " + q])
            r = out["rust"].pop("%d b %s" % (n, q))
            out["bookmarks"]["%d %s" % (n, q)] = {"js": sorted(x["now"] for x in runs)[4], "tuned": sorted(x["tuned"] for x in runs)[4], "rust": r["median"], "same": runs[0]["same"] and r["sameAsJs"]}
    keys("20,000 bookmarks: ", ["report"], 1)
    json.dump(out, sys.stdout, indent=1)
finally:
    shutil.rmtree(root, ignore_errors=True)
