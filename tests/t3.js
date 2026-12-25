// T3 Code: the "t3 …" mode (providers/t3.js) and its helper (bin/commandbar-t3),
// against a stand-in `t3` command. Part of `node tests/run.js`; also runs alone
// with `node tests/t3.js`.
const load = require("./loader"), fs = require("fs"), os = require("os"), path = require("path")
const { spawnSync } = require("child_process")
const P = path.join(__dirname, "..") + "/"

module.exports = function() {
  let fails = 0
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  t3: " + name); if (!ok) fails++ }
  const Engine = load(P + "lib/Engine.js")
  const defaults = Engine.parseJsonc(fs.readFileSync(P + "config.default.json", "utf8"))
  const config = Engine.deepMerge(defaults, { t3: { projects: ["~/Code/site"] } })
  const now = () => new Date("2026-12-25T12:00:00Z")
  const thread = (id, title, over) => Object.assign({ id, title, link: "https://app.t3.codes/threads/env-1/" + id, status: "completed",
    updatedAt: "2026-12-25T10:00:00Z", waiting: false, settled: false, snoozed: false, prs: [] }, over)
  const pr = (number, state, url) => ({ repository: "me/site", number, state, url: url || "https://github.com/me/site/pull/" + number })
  const projects = [{ name: "site", error: "", threads: [
    thread("done", "Redesign the footer", { prs: [pr(7, "open"), pr(6, "merged")] }),
    thread("old", "Footer colours", { settled: true, updatedAt: "2026-12-20T10:00:00Z" }),
    thread("busy", "Speed up the build", { status: "running" }),
    thread("broke", "Update packages", { status: "failed" }),
    thread("ask", "Pick a \u202edatabase\nnow", { status: "running", waiting: true, updatedAt: "2026-12-24T10:00:00Z" }),
    thread("bad", "Bad link", { link: "javascript:alert(1)" })
  ] }]
  const svc = over => ({ now, t3: Object.assign({ installed: true, threads: projects, limits: null }, over) })
  const run = (query, over, cfg, hooks) => Engine.run(query, cfg || config, Object.assign(svc(over), hooks))
  const titles = rows => rows.map(r => r.title).join("|")

  // threads
  const all = run("t3 ").filter(r => r.group !== "Actions")
  check("needs you, working, failed, recent; settled ones are put away", titles(all) === "Pick a database now|Speed up the build|Update packages|Redesign the footer" && all[0].section === "Threads")
  check("a row says its project and age", all[1].subtitle === "2h ago · site")
  check("statuses use T3's labels", all.map(r => r.status ? r.status.label + ":" + r.status.tone : "-").join("|") === "Needs you:input|Working:working|Failed:failed|Completed:completed")
  check("a stopped run isn't called completed", run("t3 x", { threads: [{ name: "p", error: "", threads: [thread("x", "x", { status: "interrupted" })] }] })[0].status === null)
  { const Logos = load(P + "lib/T3Logos.js")
    check("logo by account, then by model", ["claudeAgent,", "codex,", "claude_work,", "mine,gpt-5.5", "mine,claude-opus-5-6", "antigravity,claude-opus-5-6", "toString,", ","].map(x => Logos.providerOf(...x.split(","))).join("|") === "claudeAgent|codex|claudeAgent|codex|claudeAgent|antigravity||")
    check("rows carry it", run("t3 x", { threads: [{ name: "p", error: "", threads: [thread("x", "x", { provider: "codex" })] }] })[0].logo === "codex")
    check("logos keep their colour, or take the theme's", /d97757/.test(Logos.source("claudeAgent", "#123456", "/p")) && /123456/.test(Logos.source("codex", "#123456", "/p")) && Logos.source("nope", "#123456", "/p") === "")
    check("the picture logo is in the plugin", fs.existsSync(Logos.source("antigravity", "#fff", P).slice(7))) }
  check("titles lose hidden characters and line breaks", all[0].title === "Pick a database now")
  check("Enter opens the desktop app's link", all[0].run.kind === "t3" && all[0].run.target === "t3code://threads/env-1/ask")
  check("a link that isn't a thread's is left out", !/Bad link/.test(titles(all)))
  check("search by title, words in any order", titles(run("t3 footer redesign")) === "Redesign the footer")
  check("typing brings settled threads back, last", titles(run("t3 footer")) === "Redesign the footer|Footer colours" && run("t3 footer")[1].section === "Settled")
  check("snoozed ones are put away too", (p => run("t3 ", p)[0].title === "No active threads" && run("t3 ", p)[0].subtitle === "Type to search your settled ones" && run("t3 z", p)[0].title === "Zed")({ threads: [{ name: "p", error: "", threads: [thread("z", "Zed", { snoozed: true })] }] }))
  check("search by project", run("t3 site").length === 5)
  check("a miss says so", titles(run("t3 zzz")) === 'No thread matches "zzz"')
  check("the same thread from two paths shows once", run("t3 build", { threads: projects.concat(projects) }).length === 1)
  check("nothing else answers in this mode", run("t3 5 km to mi").every(r => r.provider === "t3"))

  // actions
  check("actions are offered under the threads", titles(run("t3 ").slice(-3)) === "New thread…|Open pull requests|Usage limits")
  check("\"t3 us\" offers usage", (r => r.title === "Usage limits" && r.complete === "t3 usage")(run("t3 us")[0]))
  { const r = run("t3 new fix a & b?")[0]
    check("new opens an encoded draft", r.run.target === "t3code://new?prompt=fix%20a%20%26%20b%3F" && /until you send it/.test(r.subtitle)) }
  check("new without a prompt opens nothing", !run("t3 new")[0].run && !run("t3 new ")[0].run)
  check("too long a prompt opens nothing", !run("t3 new " + "x".repeat(8001))[0].run && !!run("t3 new " + "x".repeat(8000))[0].run)
  check("pr lists only open ones", (r => r.length === 1 && r[0].subtitle === "me/site #7 · 2h ago" && r[0].run.target === "https://github.com/me/site/pull/7")(run("t3 pr")))
  check("pr search misses say so", titles(run("t3 pr zzz")) === 'No open pull request matches "zzz"')
  check("only https pull requests open", titles(run("t3 pr", { threads: [{ name: "x", error: "", threads: [thread("a", "A", { prs: [pr(1, "open", "file:///etc/passwd")] })] }] })) === "No open pull requests")

  // limits
  const limits = { error: "", accounts: [{ name: "Claude", provider: "claudeAgent", checkedAt: "2026-12-25T11:55:00Z", windows: [
    { label: "Session", remaining: 56, resetsAt: "2026-12-25T14:10:00Z", minutes: 300 }, { label: "Weekly", remaining: 0, resetsAt: "" }, { label: "Odd", remaining: null }] }] }
  const use = run("t3 usage", { limits })
  check("usage shows what's left and the reset", use[0].title === "56% left · Session" && use[0].subtitle === "Resets in 2h 10m · Checked 5m ago" && use[0].section === "Claude")
  check("usage has the logo, and a bar with where even spending would be", use[0].logo === "claudeAgent" && JSON.stringify(use[0].meter) === '{"left":56,"pace":43,"color":"#d97757"}' && use[1].meter.pace === -1)
  check("0% left and no reset time still show; no number doesn't", use.length === 2 && use[1].title === "0% left · Weekly" && use[1].subtitle === "")
  check("usage says why it can't", run("t3 usage", { limits: { error: "T3 Code isn't running", accounts: [] } })[0].subtitle === "T3 Code isn't running")
  check("a thread can still be searched by a title starting with usage", titles(run("t3 usage footer")) === 'No thread matches "usage footer"')

  // loading, setup and errors
  check("says it's reading", run("t3 ", { threads: null })[0].title === "Reading your threads…" && run("t3 usage")[0].title === "Reading your limits…")
  check("no projects: how to add them", (r => r.title === "Add your T3 Code projects" && Engine.parseJsonc(r.copy).t3.projects.length === 1)(run("t3 ", {}, defaults)[0]))
  check("no projects: new and usage still work", !!run("t3 new hi", {}, defaults)[0].run && run("t3 usage", { limits }, defaults).length === 2)
  const down = [{ name: "a", error: "T3 Code isn't running", threads: [] }, { name: "b", error: "T3 Code isn't running", threads: [] }]
  check("one problem is said once, for every project", (r => r.length === 1 && r[0].title === "T3 Code isn't running" && r[0].subtitle === "a, b")(run("t3 x", { threads: down })))

  check("one bad project doesn't hide that the others have nothing", titles(run("t3 pr zzz", { threads: projects.concat(down[0]) })) === 'No open pull request matches "zzz"|T3 Code isn\'t running')
  { const apps = [{ id: "t3code", name: "T3 Code (Nightly)", generic: "", comment: "", keywords: [], icon: "t3code", actions: [] }]
    const at = x => run(x, {}, config, { apps }), has = r => r.title === "Open T3 Code" && r.run.kind === "app" && r.run.target === "t3code"
    check("t3 alone lists the same as t3 and a space", titles(at("t3")) === titles(at("t3 ")) && at("t3")[0].title === "Pick a database now")
    check("opening the app leads the actions", has(at("t3").filter(r => r.group === "Actions")[0]) && at("t3").filter(has).length === 1)
    check("\"t3 code\" and \"t3 open\" put it first", has(at("t3 code")[0]) && has(at("t3 open")[0]) && !at("t3 footer").some(has))
    check("T3 Code goes by its name, not a chat bubble or the app's icon", run("t3", { threads: null })[0].icon === "T3" && at("t3 code")[0].icon === "T3" && !at("t3 code")[0].image
      && at("?").find(r => r.title === "T3 Code").icon === "T3" && Engine.mode("t3", config, { t3: { installed: true } }).icon === "")
    check("no desktop app, no row", !run("t3").some(has))
    check("other words starting with t3 are left alone", !run("t3x").some(r => r.run && r.run.kind === "t3")) }

  check("a search that finds something leaves problems out", titles(run("t3 footer", { threads: projects.concat(down[0]) })) === "Redesign the footer|Footer colours")
  check("one project can be a plain string", run("t3", {}, Engine.deepMerge(config, { t3: { projects: "~/Code/site" } }))[0].title === "Pick a database now")
  check("a broken settings file is said, not hidden", /mistake in commandbar\.json/.test(run("t3", {}, defaults, { configError: "SyntaxError: x" })[0].title))
  { const apps = [{ id: "t3code", name: "T3 Code", generic: "", comment: "", keywords: [], icon: "", actions: [] }], opens = r => r.run.kind === "app" && r.actionLabel === "Open T3 Code"
    check("T3 closed: Enter opens it", opens(run("t3 x", { threads: down }, config, { apps })[0]) && opens(run("t3 usage", { limits: { error: "T3 Code isn't running", accounts: [] } }, config, { apps })[0])) }

  // search
  { const some = names => ({ threads: [{ name: "commandbar", error: "", threads: names.map((n, i) => thread("n" + i, n)) }] })
    check("words match where words start", titles(run("t3 ne", some(["Stopped one", "Fix new signup"])).filter(r => r.group === "Threads")) === "Fix new signup")
    check("or anywhere, when nothing starts with it", run("t3 bar", some(["One"]))[0].title === "One") }
  check("a state finds its threads", titles(run("t3 failed")) === "Update packages" && titles(run("t3 settled")) === "Footer colours" && titles(run("t3 working")) === "Speed up the build")
  check("while you're still typing it, and as the label reads", titles(run("t3 work")) === "Speed up the build" && titles(run("t3 needs you")) === "Pick a database now")
  { const idle = { threads: [{ name: "p", error: "", threads: [thread("a", "Alpha")] }] }
    check("a state nothing is in is answered", ["working", "wor", "needs you", "failed", "settled"].map(w => titles(run("t3 " + w, idle))).join("|") === "No threads are working right now|No threads are working right now|No threads need you right now|No failed threads|No settled threads") }
  check("pull requests by number and repository", run("t3 pr 7")[0].run.target.endsWith("/7") && run("t3 pr me/site").length === 1 && run("t3 pr #7")[0].run)
  check("a pull request T3 hasn't looked up yet counts as open", !!run("t3 pr", { threads: [{ name: "x", error: "", threads: [thread("a", "A", { prs: [pr(1, "")] })] }] })[0].run)
  check("prs and limits work too", titles(run("t3 prs")) === titles(run("t3 pr")) && titles(run("t3 limits", { limits })) === titles(run("t3 usage", { limits })))

  // a refresh keeps what Enter does
  { const before = run("t3"), more = run("t3", { threads: [{ name: "site", error: "", threads: [thread("first", "Newly waiting", { waiting: true, updatedAt: "2026-12-25T11:59:00Z" })].concat(projects[0].threads) }] })
    const kept = row => more[Engine.sameRow(more, row)].title
    check("refresh: the top thread stays selected", more[0].title === "Newly waiting" && kept(before[0]) === before[0].title)
    check("refresh: so does an action", kept(before.find(r => r.title === "Usage limits")) === "Usage limits")
    check("refresh: from \"Reading…\" or a thread that's gone, the top", kept(run("t3", { threads: null })[0]) === "Newly waiting" && kept({ run: { target: "gone" } }) === "Newly waiting" && Engine.sameRow([], before[0]) === 0) }

  // when it's asked, and when it steps aside
  { let asked = [], hooks = { requestT3Threads: p => asked.push(p.join()), requestT3Limits: () => asked.push("limits") }
    for (const x of ["t", "t3x", "footer", "?", "?t3", "? thread"]) run(x, {}, config, hooks)
    check("T3 is never asked outside the mode, or by help", asked.length === 0)
    run("t3 ", {}, config, hooks); run("t3 usage", {}, config, hooks)
    check("only what's shown is asked for", asked.join("|") === "~/Code/site|limits")
    asked = []; run("t3 new a long prompt", {}, config, hooks); check("typing a prompt doesn't read the projects again", asked.length === 0) }
  const chip = (x, installed, cfg) => (Engine.mode(x, cfg || config, { t3: { installed } }) || {}).label
  check("the chip", chip("t3 x", true) === "T3 Code" && chip("t3", true) === "T3 Code" && !chip("t3x", true) && !chip("t3 x", false))
  check("without T3 Code there's no sign of it", !run("t3 x", { installed: false }).some(r => r.provider === "t3") && !/T3/.test(titles(run("t3", { installed: false }))) && !/T3/.test(titles(run("?", { installed: false }))))
  check("found by name, and in help", /Search T3 Code threads/.test(titles(run("threads"))) && /T3 Code/.test(titles(run("?"))) && run("?t3").length === 4)
  const own = Engine.deepMerge(config, { commands: [{ keyword: "t3", title: "Mine", open: "https://example.com/?q={q}" }] })
  check("your own t3 command wins", !run("t3 x", {}, own).some(r => r.provider === "t3") && chip("t3 x", true, own) === "Mine")
  check("off when it isn't in providers", !run("t3 x", {}, Engine.deepMerge(config, { providers: ["math"] })).length)

  // the helper
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "commandbar-t3-")), bin = home + "/bin"
  fs.mkdirSync(bin)
  const stub = (name, body) => fs.writeFileSync(bin + "/" + name, "#!/bin/bash\n" + body + "\n", { mode: 0o755 })
  const env = { HOME: home, PATH: bin + ":/usr/bin", OUT: home }
  const helper = (args, e) => spawnSync(P + "bin/commandbar-t3", args, { env: Object.assign({}, env, e), encoding: "utf8" })
  const read = f => { try { return fs.readFileSync(home + "/" + f, "utf8") } catch (e) { return "" } }
  check("helper: not installed", helper(["installed"], { PATH: "/nowhere" }).status === 1)
  check("helper: without t3 it says so", /isn't installed/.test(JSON.parse(helper(["threads", "x"], { PATH: "/nowhere" }).stdout).projects[0].error))
  fs.writeFileSync(home + "/threads.json", JSON.stringify([{ threadId: "a", title: "A", link: "l", status: "running", waitingForInput: true, pullRequests: null, secret: "s3cret" }, "junk"]))
  fs.writeFileSync(home + "/limits.json", JSON.stringify({ accounts: [{ displayName: "Claude", email: "me@example.com", limits: { windows: [{ label: "Session", remainingPercent: 5 }] } }, { displayName: "", driver: "codex", limits: null }] }))
  stub("t3", `printf '%s\\n' "$*" >> "$OUT/calls"
case "$*" in
  *down*) echo "No running T3 Code server uses /x. Start T3 Code, then retry." >&2; exit 1;;
  *nope*) echo "No T3 Code project matches 'nope'." >&2; exit 1;;
  *odd*) echo "not json";;
  "thread list"*) cat "$OUT/threads.json";;
  "usage limits") cat "$OUT/limits.json";;
esac`)
  check("helper: installed", helper(["installed"]).status === 0)
  { const r = helper(["threads", "~/Code/site/", "/down", "/nope", "/odd", "--help; touch " + home + "/pwned", "/nope"]), got = JSON.parse(r.stdout).projects
    check("helper: ~ is your home, and the name is the folder's", got[0].name === "site" && read("calls").includes("--project=" + home + "/Code/site/ --json"))
    check("helper: only the fields shown are passed on", got[0].threads.length === 1 && got[0].threads[0].waiting === true && !/s3cret/.test(r.stdout))
    check("helper: each project's problem in words", got.slice(1, 4).map(p => p.error).join("|") === "T3 Code isn't running|Not a T3 Code project. Check \"projects\" in commandbar.json|T3 Code gave an answer the bar can't read")
    check("helper: a repeated project is asked once", got.length === 5)
    check("helper: a project name is never an option or a command", read("calls").includes("--project=--help; touch") && !fs.existsSync(home + "/pwned")) }
  { const r = helper(["limits"]), got = JSON.parse(r.stdout)
    check("helper: limits, without your email", got.accounts[0].windows[0].remaining === 5 && got.accounts[1].windows.length === 0 && !/example\.com/.test(r.stdout))
    fs.writeFileSync(home + "/limits.json", '{"accounts":["x"]}')
    check("helper: limits in a new shape say so", /can't read/.test(JSON.parse(helper(["limits"]).stdout).error)) }
  stub("t3", 'printf "DESCRIPTION\\n  Run T3\\n\\nERROR\\n  Unexpected positional argument: usage\\n" >&2; exit 1')
  check("helper: a T3 Code without the command says so", JSON.parse(helper(["limits"]).stdout).error === "This needs a newer T3 Code")
  stub("t3", 'echo "Could not read usage from the running T3 Code server. Check that it is up to date." >&2; exit 1')
  check("helper: a server that can't answer isn't called closed", /^Could not read usage/.test(JSON.parse(helper(["limits"]).stdout).error))
  stub("xdg-open", 'printf %s "$1" > "$OUT/opened"')
  stub("hyprctl", 'printf "%s\\n" "$*" >> "$OUT/hypr"; echo ok')
  stub("notify-send", 'printf %s "$*" > "$OUT/notified"')
  stub("xdg-mime", "echo t3code.desktop")
  check("helper: opens a thread and focuses the app", helper(["open", "t3code://threads/env-1/a"]).status === 0 && read("opened") === "t3code://threads/env-1/a" && /com\.t3tools\.T3Code/.test(read("hypr")) && read("hypr").trim().split("\n").length === 1)
  check("helper: opens a draft", helper(["open", "t3code://new?prompt=a%20b"]).status === 0 && read("opened") === "t3code://new?prompt=a%20b")
  fs.rmSync(home + "/opened")
  check("helper: opens nothing else", ["https://example.com", "t3code://pair?x=1", "t3code://threads/a/../b", "--version", "t3code://threads/a/b\n"].every(l => helper(["open", l]).status === 2) && !read("opened"))
  stub("xdg-mime", "true")
  check("helper: no desktop app: says so", helper(["open", "t3code://threads/e/a"]).status === 1 && /Can't find the T3 Code app/.test(read("notified")) && !read("opened"))
  fs.rmSync(home, { recursive: true, force: true })
  return fails
}

if (require.main === module) { const n = module.exports(); console.log(n ? n + " FAILED" : "all passed"); process.exit(n ? 1 : 0) }
