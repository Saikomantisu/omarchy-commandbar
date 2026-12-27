// node tests/run.js — exercises every provider against mocked rates, zones and clock.
const load = require("./loader")
const P = require("path").join(__dirname, "..") + "/"
const Engine = load(P + "lib/Engine.js")
const defaults = Engine.parseJsonc(require("fs").readFileSync(P + "config.default.json", "utf8"))
// Most cases run as a Sri Lanka user; the neutral defaults are checked separately below.
const config = Engine.deepMerge(defaults, { currency: { home: "LKR", favorites: ["USD", "EUR", "INR"] }, time: { home: "Asia/Colombo" } })
const rates = { rates: { USD: 1, LKR: 300.5, EUR: 0.9, INR: 83.2, GBP: 0.78, JPY: 150 }, updated: 1790000000, stale: false }
const zones = { "Asia/Colombo": { offset: 330, abbr: "+0530" }, "UTC": { offset: 0, abbr: "UTC" }, "America/New_York": { offset: -240, abbr: "EDT" }, "Europe/London": { offset: 60, abbr: "BST" }, "America/Los_Angeles": { offset: -420, abbr: "PDT" }, "Asia/Tokyo": { offset: 540, abbr: "JST" } }
const now = () => new Date(2026, 8, 23, 14, 0)   // 23 Sep 2026 14:00 local
let fails = 0
let CLIP_TIMINGS = {}
const emojis = JSON.parse(require("fs").readFileSync(process.env.OMARCHY_EMOJIS || "/usr/share/omarchy/shell/plugins/emojis/emojis.json", "utf8"))
const processes = [
  { pid: 101, rss: 400000, cpu: 12.5, name: "chrome", args: "/opt/google/chrome/chrome" },
  { pid: 102, rss: 200000, cpu: 3.0, name: "chrome", args: "/opt/google/chrome/chrome --type=renderer" },
  { pid: 103, rss: 50000, cpu: 0.1, name: "Web Content", args: "/usr/lib/firefox/firefox -contentproc" },
  { pid: 104, rss: 90000, cpu: 20.0, name: "node", args: "node server.js" }
]
const app = (id, name, generic, actions, keywords) => ({ id, name, generic: generic || "", comment: "", keywords: keywords || [], icon: id, actions: (actions || []).map((n, i) => ({ index: i, name: n })) })
const apps = [
  app("brave-browser", "Brave", "Web Browser", ["New Window", "New Private Window"]),
  app("firefox", "Firefox", "Web Browser", ["New Window", "New Private Window"]),
  app("org.gnome.Nautilus", "Files", "File Manager", [], ["folder", "explorer"]),
  app("Alacritty", "Alacritty", "Terminal", [], ["shell", "prompt"]),
  app("code", "Visual Studio Code", "Text Editor", ["New Empty Window"]),
  app("org.localsend.localsend_app", "LocalSend", "File Sharing"),
  app("signal", "Signal", "Messenger")
]
let launches = { "firefox": 12 }
const windows = [
  { address: "0xa1", cls: "firefox", title: "Mozilla Firefox", workspace: "2", focus: 0 },          // the one you're in: never listed
  { address: "0xb1", cls: "brave-browser", title: "Netflix - Brave", workspace: "1", focus: 1 },
  { address: "0xb2", cls: "brave-browser", title: "GitHub - Brave", workspace: "3", focus: 3 },
  { address: "0xc1", cls: "org.gnome.Nautilus", title: "Images", workspace: "5", focus: 2 },
  { address: "0xd1", cls: "com.mitchellh.ghostty", title: "~/Code", workspace: "special:scratch", focus: 4 },
  { address: "$(rm -rf ~)", cls: "evil", title: "Evil window", workspace: "1", focus: 5 }
]
let requested = 0
let openWindows = []   // the app tests run with nothing open; the window tests switch these on
// Stands in for services/Uuids.qml: one UUID ready, taking it makes the next.
let nextUuid = require("crypto").randomUUID()
function q(query) { return Engine.run(query, config, { rates, zones, now, ratesStatus: "", emojis, processes, apps, windows: openWindows, launches, requestProcesses: () => requested++,
                                                       uuid: nextUuid, requestUuid: () => { nextUuid = require("crypto").randomUUID() } }) }
function expect(query, want) {
  const rows = q(query)
  const top = rows[0] ? rows[0].title : "(none)"
  const ok = want === null ? rows.length === 0 : (want instanceof RegExp ? want.test(top) : top === want)
  if (!ok) fails++
  console.log((ok ? "ok  " : "FAIL") + "  " + JSON.stringify(query).padEnd(30) + " → " + top + (rows[0] ? "  | " + rows[0].subtitle : "") + (ok ? "" : "   (want " + want + ")"))
}
expect("2+3*4", "14"); expect("2^10", "1,024"); expect("15% of 200", "30"); expect("200+10%", "220"); expect("200 - 15%", "170")
expect("sqrt(16)", "4"); expect("2pi", "6.283185307"); expect("3(4+1)", "15"); expect("3x4", "12"); expect("10 % 3", "1"); expect("10 mod 4", "2")
expect("0.1+0.2", "0.3"); expect("1,000 * 3", "3,000"); expect("max(1,5,3)", "5"); expect("-2^2", "-4"); expect("5!", "120"); expect("1/0", "∞"); expect("2e3+1", "2,001")
expect("2/3", "0.6666666667"); expect("12345678901+1", "12,345,678,902")
{ const r = q("12345678901+1")[0]; const ok = r.title === "12,345,678,902" && r.copy === "12345678902"
  console.log((ok ? "ok  " : "FAIL") + "  large exact integer → " + r.title + " / " + r.copy); if (!ok) fails++ }
expect("1e15+1", "1,000,000,000,000,001")
{ const r = q("1e15+1")[0]; const ok = r.title === "1,000,000,000,000,001" && r.copy === "1000000000000001"
  console.log((ok ? "ok  " : "FAIL") + "  large integer display and copy → " + r.title + " / " + r.copy); if (!ok) fails++ }
expect("50% of 24691357802", "12,345,678,901")
{ const r = q("50% of 24691357802")[0]; const ok = r.title === "12,345,678,901" && r.copy === "12345678901"
  console.log((ok ? "ok  " : "FAIL") + "  exact percentage integer → " + r.title + " / " + r.copy); if (!ok) fails++ }
expect("50% of 2000000000000002", "1,000,000,000,000,001")
{ const r = q("50% of 2000000000000002")[0]; const ok = r.title === "1,000,000,000,000,001" && r.copy === "1000000000000001"
  console.log((ok ? "ok  " : "FAIL") + "  exact large percentage integer → " + r.title + " / " + r.copy); if (!ok) fails++ }
{ const r = q("0.56*1e16")[0]; const ok = r.copy === "5600000000000000"
  console.log((ok ? "ok  " : "FAIL") + "  floating-point integer artifact is rounded → " + r.copy); if (!ok) fails++ }
expect("(1.1-1)*5e16", "5,000,000,000,000,000")
{ const r = q("(1.1-1)*5e16")[0]; const ok = r.copy === "5000000000000000"
  console.log((ok ? "ok  " : "FAIL") + "  cancellation error is rounded → " + r.title + " / " + r.copy); if (!ok) fails++ }
{ const r = q("sqrt(2)*sqrt(2)*1e16")[0]; const ok = r.title === "20,000,000,000,000,000" && r.copy === "20000000000000000"
  console.log((ok ? "ok  " : "FAIL") + "  approximate root artifact is rounded → " + r.title + " / " + r.copy); if (!ok) fails++ }
{ const r = q("2^0.5*2^0.5*1e16")[0]; const ok = r.title === "20,000,000,000,000,000" && r.copy === "20000000000000000"
  console.log((ok ? "ok  " : "FAIL") + "  approximate power artifact is rounded → " + r.title + " / " + r.copy); if (!ok) fails++ }
{ const r = q("floor(1000000000000001.01)")[0]; const ok = r.title === "1,000,000,000,000,001" && r.copy === "1000000000000001"
  console.log((ok ? "ok  " : "FAIL") + "  exact floor result keeps integer precision → " + r.title + " / " + r.copy); if (!ok) fails++ }
expect("200+(10%)", "200.1")
{ const r = q("200+(10%)")[0]; const ok = r.title === "200.1" && r.copy === "200.1"
  console.log((ok ? "ok  " : "FAIL") + "  grouped percentage stays fractional → " + r.title + " / " + r.copy); if (!ok) fails++ }
{ const r = q("(-0.5)^3*8+2e15")[0]; const ok = r.title === "1,999,999,999,999,999" && r.copy === "1999999999999999"
  console.log((ok ? "ok  " : "FAIL") + "  exact negative power keeps integer precision → " + r.title + " / " + r.copy); if (!ok) fails++ }
expect("hello", null); expect("42", null); expect("(1+2", null); expect("", null)
expect("100 usd to lkr", "30,050 LKR"); expect("100usd in eur", "90 EUR"); expect("$50", "15,025 LKR"); expect("€20 to inr", /^1,848\.89 INR$/)
expect("50 eur", /LKR$/); expect("usd lkr", "300.5 LKR"); expect("usd to lkr", "300.5 LKR"); expect("12*50 usd", "180,300 LKR"); expect("1 lkr", /USD$/); expect("usd", null)
expect("time", /Colombo/); expect("time in tokyo", /Tokyo/); expect("tokyo time", /Tokyo/); expect("3pm lkt to pst", "02:30 Los Angeles"); expect("15:30 in london", "11:00 London")
expect("9am to tokyo", "12:30 Tokyo"); expect("11pm to tokyo", "02:30 Tokyo (+1 day)")
expect("days until dec 25", /^93 days/); expect("today + 45 days", "Sat, 7 Nov 2026"); expect("2026-01-01 to 2026-09-23", /^265 days/); expect("next friday", "Fri, 25 Sep 2026")
expect("days since jan 1", /^265 days/); expect("in 2 weeks", "Wed, 7 Oct 2026"); expect("until christmas", /^93 days/); expect("dec 25", "Fri, 25 Dec 2026")
// Month arithmetic stays in the target month when the day doesn't exist there.
expect("2026-01-31 + 1 month", "Sat, 28 Feb 2026"); expect("2028-01-31 + 1 month", "Tue, 29 Feb 2028"); expect("2026-03-31 - 1 month", "Sat, 28 Feb 2026")
expect("2026-10-31 + 4 months", "Sun, 28 Feb 2027"); expect("2026-01-31 + 2 months", "Tue, 31 Mar 2026"); expect("2026-01-15 + 1 month", "Sun, 15 Feb 2026")
expect("g foo bar", "Search Google: foo bar"); expect("g", "Search Google…"); expect("lock", "Lock screen"); expect("lo", "Lock screen")
// emoji
expect(":fire", /fire/); expect("emoji thumbs up", /thumbs up/); expect(":", "Type a word after the colon"); expect(":zzqx", null)
{ const r = q(":fire")[0]; const ok = r.icon === "🔥" && r.copy === "🔥" && r.run.target === "omarchy-menu-emoji-insert '🔥'; printf %s '🔥' | wl-copy"
  console.log((ok ? "ok  " : "FAIL") + "  :fire row → " + r.icon + " " + r.run.target); if (!ok) fails++ }
{ const r = Engine.run(":fire", { providers: ["emoji"], emoji: { onEnter: "copy" } }, { emojis })[0]; const ok = !r.run && r.copy === "🔥"
  console.log((ok ? "ok  " : "FAIL") + "  emoji onEnter=copy → no run, copies " + r.copy); if (!ok) fails++ }
// processes
expect("kill", "Quit node"); expect("kill chrome", "Quit all 2 \"chrome\" processes"); expect("kill web", "Quit Web Content"); expect("kill zzz", /^No process/)
expect("kill -9 node", "Force quit node"); expect("killer", null)
{ const rows = q("kill chrome"); const ok = rows[0].run.target === "kill -TERM 101 102" && rows[1].run.target === "kill -TERM 101" && q("kill -9 node")[0].run.target === "kill -KILL 104" && requested > 0
  console.log((ok ? "ok  " : "FAIL") + "  kill targets → " + rows[0].run.target + " | " + q("kill -9 node")[0].run.target + " | requested " + requested); if (!ok) fails++ }
{ const r = Engine.run("kill x", { providers: ["processes"] }, { requestProcesses: () => {} })[0]; const ok = r.title === "Reading your processes…" && !r.run
  console.log((ok ? "ok  " : "FAIL") + "  kill before snapshot → " + r.title); if (!ok) fails++ }
// Every kill target must be exactly "kill -SIG <digits…>" — nothing from args/names reaches the shell.
{ const all = ["kill", "kill chrome", "kill web", "kill -9 chrome"].flatMap(x => q(x)).filter(r => r.run)
  const ok = all.every(r => /^kill -(TERM|KILL)( \d+)+$/.test(r.run.target))
  console.log((ok ? "ok  " : "FAIL") + "  " + all.length + " kill targets are pid-only"); if (!ok) fails++ }

// apps
expect("brave", "Brave"); expect("firefox", "Firefox"); expect("fire", "Firefox"); expect("files", "Files"); expect("nautilus", "Files")
expect("term", "Alacritty"); expect("vsc", "Visual Studio Code"); expect("studio code", "Visual Studio Code"); expect("local", "LocalSend")
expect("brave new window", "New Window"); expect("firefox priv", "New Private Window"); expect("zzzq", null)
expect("brvae", "Brave"); expect("firefx", "Firefox"); expect("firefoxx", "Firefox"); expect("firwfox", "Firefox")
expect("visual studio cdoe", "Visual Studio Code"); expect("loaclsend", "LocalSend")
expect("brvxe", null); expect("brvae new", null); expect("browzer", null)
{ const rows = q("brvae")
  const ok = rows.length === 1 && rows[0].run.kind === "app" && rows[0].run.target === "brave-browser" && rows[0].run.action === undefined
  console.log((ok ? "ok  " : "FAIL") + "  app typos offer only the launcher, without window actions"); if (!ok) fails++ }
{ const search = text => Engine.run(text, config, { apps: apps.concat(app("brvae", "Brvae"), app("zoom", "Zoom"), app("hlep", "Hlep")) })
  const ok = search("brvae").map(r => r.title).join() === "Brvae" && !search("zom").length && !search("help").some(r => r.title === "Hlep")
  console.log((ok ? "ok  " : "FAIL") + "  short queries and existing results get no typo suggestions"); if (!ok) fails++ }
{ const rows = q("brave"); const ok = rows[0].run.kind === "app" && rows[0].run.target === "brave-browser" && rows[0].run.action === undefined
    && rows[1].title === "New Window" && rows[1].run.action === 0 && rows[2].title === "New Private Window" && rows[0].image === "brave-browser"
  console.log((ok ? "ok  " : "FAIL") + "  \"brave\" → app, then its window actions → " + rows.slice(0, 3).map(r => r.title).join(" | ")); if (!ok) fails++ }
// The point of the launcher: an app query never offers to change a default.
{ const all = ["brave", "browser", "default", "firefox", "term"].flatMap(x => q(x))
  const ok = all.every(r => !/default/i.test(r.title + " " + (r.run ? r.run.target : "")))
  console.log((ok ? "ok  " : "FAIL") + "  no default-changing rows among " + all.length + " app results"); if (!ok) fails++ }
{ const f = q("f").map(r => r.title); const ok = f[0] === "Firefox" && f.includes("Files")
  console.log((ok ? "ok  " : "FAIL") + "  launch history orders equal matches → " + f.slice(0, 3).join(" | ")); if (!ok) fails++ }
{ const ok = q("web browser").map(r => r.title).slice(0, 2).sort().join() === "Brave,Firefox" && q("2+2").length === 1 && q("100 usd to lkr")[0].title === "30,050 LKR"
  console.log((ok ? "ok  " : "FAIL") + "  generic-name search, and apps stay out of answers"); if (!ok) fails++ }

// units
expect("5 km to mi", "3.1069 mi"); expect("5km in miles", "3.1069 mi"); expect("180 lb to kg", "81.6466 kg"); expect("72f", "22.2222 °C"); expect("100 c to f", "212 °F")
expect("0 k to c", "-273.15 °C"); expect("5 ft 11 in to cm", "180.34 cm"); expect("5 in to cm", "12.7 cm"); expect("2 cups in ml", "473.1765 mL"); expect("90 min to hours", "1.5 h")
expect("10 gb to mb", "10,000 MB"); expect("1 gib in mb", "1,073.7418 MB"); expect("60 mph", "96.5606 km/h"); expect("1,500 m to km", "1.5 km"); expect("1 acre to m2", "4,046.8564 m²")
expect("5 min", null); expect("5 kg to km", null); expect("convert units", "Convert units")
{ const r = q("5 km"); const ok = r[0].title === "3.1069 mi" && r[0].copy === "3.1069" && /5 km → mi · Length/.test(r[0].subtitle)
  console.log((ok ? "ok  " : "FAIL") + "  \"5 km\" → counterpart, copies the bare number"); if (!ok) fails++ }
{ const ok = q("in 2 weeks")[0].title === "Wed, 7 Oct 2026" && q("3pm lkt to pst")[0].title === "02:30 Los Angeles" && q("2026-01-01 to 2026-09-23")[0].provider === "time" && q("2+2")[0].title === "4"
  console.log((ok ? "ok  " : "FAIL") + "  units leave dates, times and maths alone"); if (!ok) fails++ }

// windows
openWindows = windows
{ const r = q("brave"); const t = r.slice(0, 4).map(x => x.title + "/" + (x.run ? x.run.kind + ":" + (x.run.label || "") : ""))
  const ok = r[0].run.kind === "window" && r[0].run.target === "0xb1" && r[1].run.target === "0xb2" && r[2].run.kind === "app" && r[2].run.label === "open new" && r[0].image === "brave-browser"
  console.log((ok ? "ok  " : "FAIL") + "  \"brave\" → its windows by recency, then open new → " + t.join(" | ")); if (!ok) fails++ }
expect("netflix", "Netflix - Brave"); expect("images", "Images"); expect("nautilus", "Images"); expect("ghostty", "~/Code")
{ const r = q("w "); const ok = r.map(x => x.run && x.run.target).join() === "0xb1,0xc1,0xb2,0xd1" && r[3].subtitle === "Ghostty · scratchpad"
  console.log((ok ? "ok  " : "FAIL") + "  \"w \" → every other window, most recent first → " + r.map(x => x.title).join(" | ")); if (!ok) fails++ }
expect("w git", "GitHub - Brave"); expect("w zzz", /^No window/)
expect("w gith", "GitHub - Brave"); expect("w github", "GitHub - Brave"); expect("github", "GitHub - Brave")
expect("w hub", "GitHub - Brave"); expect("w git hub", "GitHub - Brave"); expect("brave github", "GitHub - Brave")
expect("w github netflix", /^No window/)
{ const ok = q("firefox")[0].run.kind === "app" && q("firefox")[0].run.label === "open new" && !q("mozilla").some(r => r.run && r.run.kind === "window")
  console.log((ok ? "ok  " : "FAIL") + "  the window you're in isn't offered; its app says open new"); if (!ok) fails++ }
{ const all = ["w ", "evil", "w evil", "brave"].flatMap(x => q(x)).filter(r => r.run && r.run.kind === "window")
  const ok = all.every(r => /^0x[0-9a-f]+$/.test(r.run.target))
  console.log((ok ? "ok  " : "FAIL") + "  " + all.length + " window targets are hex addresses only"); if (!ok) fails++ }
{ const ok = q("signal")[0].run.label === "open" && q("w")[0] && q("w").every(r => !r.run || r.run.kind !== "window")
  console.log((ok ? "ok  " : "FAIL") + "  apps without windows say open; bare \"w\" is a normal search"); if (!ok) fails++ }

openWindows = []

// Commands are found from the normal search box.
expect("emo", "Search emoji"); expect("curr", "Convert currency"); expect("goo", "Search Google"); expect("kil", "Kill a process")
expect("date", "Date calculator"); expect("help", "Show everything"); expect("exchange", "Convert currency")
{ const rows = q("clock"); const ok = /Colombo/.test(rows[0].title) && rows.some(r => r.title === "World clock" && r.complete === "time")
  console.log((ok ? "ok  " : "FAIL") + "  \"clock\" → real answer first, World Clock command below"); if (!ok) fails++ }
{ const c = q("curr")[0]; const ok = c.complete === "100 usd to lkr" && c.select === true && !c.copy && !c.run
  console.log((ok ? "ok  " : "FAIL") + "  command row completes \"" + c.complete + "\" selected"); if (!ok) fails++ }
{ const ok = q("lock").filter(r => r.title === "Lock screen").length === 1 && q("kill").every(r => r.title !== "Kill Process")
  console.log((ok ? "ok  " : "FAIL") + "  no duplicate command rows for exact keyword / current mode"); if (!ok) fails++ }
{ const ok = q("2+2")[0].title === "4" && q("2+2").length === 1
  console.log((ok ? "ok  " : "FAIL") + "  maths queries don't pull in commands"); if (!ok) fails++ }

// Layout data: grouped sections, hero answers, the mode chip, plain subtitles.
{ openWindows = windows
  const b = q("brave"), sums = q("2+2"), fx = q("50 eur"), lo = q("lo")
  openWindows = []
  const ok = b[0].section === "Windows" && !b[1].section && b[2].section === "Apps" && !b[0].hero
    && sums[0].hero && !sums[0].section
    && fx[0].hero && fx[1].section === "Currency"
    && lo[0].section === "Commands" && lo[1].section === "Apps" && q("lock")[0].subtitle === "Runs omarchy-system-lock"
  console.log((ok ? "ok  " : "FAIL") + "  sections " + b.map(r => r.section || "·").join(",") + " | hero on answers only | " + q("lock")[0].subtitle); if (!ok) fails++ }
{ const m = x => (Engine.mode(x, config) || {}).label || ""
  const ok = m(":fire") === "Emoji" && m("kill ") === "Processes" && m("w git") === "Windows" && m("g cats") === "Search Google" && m("lock") === "" && m("2+2") === "" && m("w") === ""
  console.log((ok ? "ok  " : "FAIL") + "  mode chip → " + [":fire", "kill ", "w git", "g cats"].map(m).join(" | ")); if (!ok) fails++ }
expect("g foo bar", "Search Google: foo bar")
{ const ok = q("g foo bar")[0].subtitle === "Opens google.com" && q("yt x")[0].subtitle === "Opens youtube.com"
  console.log((ok ? "ok  " : "FAIL") + "  keyword rows say where they go → " + q("g foo bar")[0].subtitle); if (!ok) fails++ }

// Shipped defaults are neutral: USD home currency, system time zone.
{ const svc = { rates, zones, now, localZone: "Europe/London", emojis, processes }
  const eur = Engine.run("50 eur", defaults, svc).map(r => r.title)
  const t = Engine.run("time", defaults, svc)[0].title
  const cmd = Engine.run("curr", defaults, svc)[0].complete
  const ok = /USD$/.test(eur[0]) && /GBP$/.test(eur[1]) && /London/.test(t) && cmd === "100 eur to usd" && !JSON.stringify(defaults).includes("LKR")
  console.log((ok ? "ok  " : "FAIL") + "  neutral defaults → " + eur.join(", ") + " | " + t + " | " + cmd); if (!ok) fails++ }
{ const inr = Engine.run("100 rupees", defaults, { rates })[0].title
  const lkr = q("100 rupees")[0].subtitle, rs = q("rs 500 to usd")[0].subtitle
  const ok = /INR → USD/.test(Engine.run("100 rupees", defaults, { rates })[0].subtitle) && /^100 LKR/.test(lkr) && /^500 LKR → USD/.test(rs)
  console.log((ok ? "ok  " : "FAIL") + "  rupee follows home currency → " + inr + " | " + lkr + " | " + rs); if (!ok) fails++ }

// The exchange-rate API is requested only by real currency queries.
{ const asked = []
  const svc = query => ({ rates, zones, now, emojis, processes, requestProcesses: () => {}, requestRates: () => asked.push(query) })
  const yes = ["100 usd to eur", "$50", "50 eur", "usd lkr", "12*50 usd"], no = ["2+2", "time", "hello", "?", ":fire", "curr", "kill", "g usd", "days until dec 25", ""]
  for (const x of yes.concat(no)) Engine.run(x, config, svc(x))
  const ok = yes.every(x => asked.includes(x)) && no.every(x => !asked.includes(x))
  console.log((ok ? "ok  " : "FAIL") + "  rates requested only for currency queries → " + asked.join(" | ")); if (!ok) fails++ }

// Hotkey: which Lua gets sent to `hyprctl eval`.
{ const H = load(P + "lib/Hotkey.js"), cmd = "omarchy-shell shell toggle io.github.saikomantisu.commandbar"
  const other = { modmask: 64, key: "K", description: "Keybindings", dispatcher: "__lua" }
  const mine = { modmask: 64, key: "PERIOD", description: "Command bar", dispatcher: "__lua" }
  const foreign = { modmask: 64, key: "PERIOD", description: "Keybindings", dispatcher: "__lua" }
  const j = a => JSON.stringify(a)
  const checks = [
    ["parse", JSON.stringify(H.parseCombo("super + alt + c")) === '{"mask":72,"key":"C"}' && H.parseCombo("") === null && H.parseCombo("SUPER +") !== null && H.parseCombo("C + SUPER") === null],
    ["binds when free", (r => r.bound && r.lua.length === 2 && r.lua[0] === 'hl.bind("SUPER + PERIOD", hl.dsp.exec_cmd("' + cmd + '"), { description = "Command bar" })')(H.plan(j([other]), "SUPER + PERIOD", cmd))],
    ["bound twice → unbind, bind once", (r => r.bound && r.lua.length === 3 && r.lua[0] === 'hl.unbind("SUPER + PERIOD")' && /^hl\.bind\("SUPER \+ PERIOD"/.test(r.lua[1]))(H.plan(j([other, mine, mine]), "SUPER + PERIOD", cmd))],
    ["bound twice + foreign conflict → no bind, no unbind", (r => !r.bound && r.conflict !== "" && r.lua.length === 0)(H.plan(j([mine, mine, foreign]), "SUPER + PERIOD", cmd))],
    ["already bound → nothing", (r => r.bound && r.lua.length === 0)(H.plan(j([other, mine]), "SUPER + PERIOD", cmd))],
    ["key changed → unbind old, bind new", (r => r.bound && r.lua[0] === 'hl.unbind("SUPER + PERIOD")' && /^hl\.bind\("SUPER \+ ALT \+ C"/.test(r.lua[1]))(H.plan(j([mine]), "SUPER + ALT + C", cmd))],
    ["old key bound twice → one unbind", (r => r.bound && r.lua.length === 3 && r.lua.filter(s => s === 'hl.unbind("SUPER + PERIOD")').length === 1)(H.plan(j([mine, mine]), "SUPER + ALT + C", cmd))],
    ["taken by another → no bind, conflict", (r => !r.bound && r.conflict === "Keybindings" && r.lua.length === 0)(H.plan(j([other]), "SUPER + K", cmd))],
    ["key changed to taken → unbind old, conflict", (r => !r.bound && r.conflict !== "" && r.lua.length === 1 && r.lua[0] === 'hl.unbind("SUPER + PERIOD")')( H.plan(j([mine, other]), "SUPER + K", cmd))],
    ["hotkey \"\" → unbind ours only", (r => !r.bound && r.lua.join() === 'hl.unbind("SUPER + PERIOD")')(H.plan(j([other, mine]), "", cmd))],
    ["lua strings escaped", H.luaString('a"b\\c') === '"a\\"b\\\\c"'],
    ["bad json → still binds", H.plan("not json", "SUPER + PERIOD", cmd).bound]
  ]
  for (const [name, ok] of checks) { console.log((ok ? "ok  " : "FAIL") + "  hotkey: " + name); if (!ok) fails++ } }

// help: topics, a topic's examples with live answers, search, and quiet previews
{ const top = q("?"), titles = top.map(r => r.title).join("|")
  const ok = titles === "Open an app|Switch window|Files|Clipboard history|Calculator|Units|Currency|Time zones|Dates|Emoji and symbols|Kill a process|Generate and encode|Web address|Open a bookmark|Ask your agent|Keywords"
    && top.every(r => r.help && !r.run && !r.copy && r.actionLabel === "Open") && top[4].complete === "?calc" && !top[0].section
  console.log((ok ? "ok  " : "FAIL") + "  \"?\" → " + titles); if (!ok) fails++ }
{ const u = q("?units"), sub = u.map(r => r.title + " " + r.subtitle)
  const ok = u[0].section === "Units" && u[0].title === "5 km to mi" && u[0].subtitle === "→ 3.1069 mi" && u[0].complete === "5 km to mi" && u[0].select
    && u.every(r => r.actionLabel === "Try it" && r.helpTopic === "units")
  console.log((ok ? "ok  " : "FAIL") + "  \"?units\" → " + sub.slice(0, 2).join(" | ")); if (!ok) fails++ }
{ const k = q("?kill"), e = q("?emoji"), c = q("?currency"), kw = q("?keywords")
  const ok = k[0].subtitle === "Your processes. Busiest first" && !k[0].select && k[0].complete === "kill "
    && /^→ 🔥 fire/.test(e[1].subtitle) && /^→ .*EUR$/.test(c[0].subtitle)
    && kw[0].title === "g …" && kw[0].complete === "g " && kw[4].title === "lock" && kw[0].subtitle === "Search Google. Opens google.com" && kw[4].subtitle === "Lock screen. Runs omarchy-system-lock"
  console.log((ok ? "ok  " : "FAIL") + "  notes for prefixes, live answers otherwise → " + [k[0].subtitle, e[1].subtitle, c[0].subtitle, kw[0].subtitle].join(" | ")); if (!ok) fails++ }
{ const before = requested, asked = []
  const svc = { rates, zones, now, emojis, processes, apps, windows: [], launches, requestProcesses: () => requested++, requestRates: () => asked.push(1) }
  for (const x of ["?", "?kill", "?currency", "?units", "?time", "?money"]) Engine.run(x, config, svc)
  const ok = requested === before && asked.length === 0
  console.log((ok ? "ok  " : "FAIL") + "  browsing help never lists processes or fetches rates"); if (!ok) fails++ }
{ const m = q("?in"), none = q("?zzqx")
  const ok = m.some(r => r.helpTopic === "time") && m.some(r => r.helpTopic === "units") && none.length === 1 && /^No help matches/.test(none[0].title)
  console.log((ok ? "ok  " : "FAIL") + "  help search spans topics; misses say so"); if (!ok) fails++ }
// the two help panes: which topic is selected, whose examples show, and searching topics
{ const panes = (text, at, svc) => Engine.helpPanes(text, at, config, Object.assign({ rates, zones, now, emojis, processes, apps, windows: [], launches }, svc))
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  help panes: " + name); if (!ok) fails++ }
  const all = q("?"), list = panes("", 5), open = panes("units", 2), found = panes("in", 0), none = panes("zzqx", 0)
  check("the left lists the same topics as \"?\"", list.topics.map(r => r.complete).join() === all.map(r => r.complete).join())
  check("the selected topic's examples show, with live answers", !list.info.inTopic && list.info.index === 5 && list.info.title === "Units" && !!list.info.about && list.info.examples[0].subtitle === "→ 3.1069 mi")
  check("an open topic stays selected whichever example you're on", open.info.inTopic && open.info.index === 5 && open.topics.length === all.length)
  check("an open topic's rows are its examples", Engine.run("?units", config, { helpPanes: true }).map(r => r.complete).join() === open.info.examples.map(r => r.complete).join())
  const rows = Engine.run("?in", config, { helpPanes: true })
  check("a search lists topics, the same on the left as Enter acts on", rows.length > 1 && rows.length < all.length && rows.every(r => r.topic) && rows.map(r => r.topic).join() === found.topics.map(r => r.topic).join())
  const ids = t => panes(t, 0).topics.map(r => r.topic)
  check("a search puts a topic's name first, then its other names → " + ids("ti")[0] + ", " + ids("money") + ", " + ids("convert"),
    ids("ti")[0] === "time" && ids("ti").includes("windows") && ids("money").join() === "currency" && ids("copy")[0] === "clipboard" && ["units", "currency", "time"].every(t => ids("convert").includes(t)))
  check("a search keeps count of all topics", found.total === all.length && none.total === all.length)
  check("every topic has other names", Engine.helpTopics(config, { t3: { installed: true } }).every(t => t.keywords))
  check("file examples say what they find, not an app's name", panes("files", 0).info.examples.every(r => !/^→/.test(r.subtitle)))
  check("T3 Code's chip names it", Engine.mode("?t3", config, { t3: { installed: true } }).label === "Help · T3 Code")
  const examples = Engine.helpTopics(config, { t3: { installed: true }, agent: "claude" }).map(t => [t.title, t.examples])
  check("every example says what you get" + examples.map(([t, e]) => e.filter(x => !x.title).map(x => " → " + t + ": " + x.q).join("")).join(""), examples.every(([t, e]) => e.every(x => x.title)))
  check("an example has its name, its answer, and what to type", (e => e.name === "Convert a distance" && e.detail === "3.1069 mi" && e.title === "5 km to mi")(list.info.examples[0]))
  check("a selection past the end stays on a topic", panes("in", 99).info.index === found.topics.length - 1)
  check("no match has no topic, and says so", none.topics.length === 0 && none.info === null && /^No help matches/.test(Engine.run("?zzqx", config, { helpPanes: true })[0].title))
  let asked = 0; const ask = () => asked++
  for (let i = 0; i < all.length; i++) panes("", i, { requestProcesses: ask, requestRates: ask, requestFiles: ask, requestFolder: ask, requestT3Threads: ask, requestT3Limits: ask, requestUuid: ask })
  check("moving through topics fetches nothing", asked === 0) }
{ const m = x => (Engine.mode(x, config) || {}).label
  const ok = m("?") === "Help" && m("?units") === "Help · Units" && m("?mon") === "Help"
  console.log((ok ? "ok  " : "FAIL") + "  help chip → " + [m("?"), m("?units")].join(" | ")); if (!ok) fails++ }
expect(" ? ", "Open an app")
const r = q("g foo & bar")[0].run; console.log("      url:", r.target)
const cmds = Engine.run("x it's; rm -rf ~", { providers: ["commands"], commands: [{ keyword: "x", run: "echo {q}" }] }, {})[0].run
console.log("      cmd:", cmds.target)
const out = require("child_process").execFileSync("bash", ["-c", cmds.target]).toString().trim()
console.log((out === "it's; rm -rf ~" ? "ok  " : "FAIL") + "  shell quoting → " + out); if (out !== "it's; rm -rf ~") fails++
// JavaScript's replacement patterns ($', $&, $$, $`) stay plain text, even with {q} twice.
{ const bad = ["costs 5$", "a$$b", "x$&y", "x$`y", "$'", "; echo INJECTED; $"].filter(text => {
    const target = Engine.run("x " + text, { providers: ["commands"], commands: [{ keyword: "x", run: "printf '%s\\n' {q}; printf '%s\\n' {q}" }] }, {})[0].run.target
    const r = require("child_process").spawnSync("bash", ["-c", target], { encoding: "utf8" })
    return r.status !== 0 || r.stdout !== text + "\n" + text + "\n"
  })
  console.log((bad.length === 0 ? "ok  " : "FAIL") + "  shell quoting keeps $ patterns as text" + (bad.length ? " → " + bad.join(" | ") : "")); if (bad.length) fails++ }
// An emoji with quotes and shell syntax reaches the insert script and wl-copy
// unchanged, and nothing in it runs. Both tools are stubs that record what they got.
{ const fs = require("fs"), os = require("os"), { execFileSync } = require("child_process")
  const dir = fs.mkdtempSync(os.tmpdir() + "/commandbar-emoji-")
  const evil = "x'; touch \"" + dir + "/pwned\"; echo '$(touch " + dir + "/pwned2)`touch " + dir + "/pwned3`"
  fs.writeFileSync(dir + "/omarchy-menu-emoji-insert", "#!/bin/bash\nprintf %s \"$1\" > \"$STUBS/typed\"\n", { mode: 0o755 })
  fs.writeFileSync(dir + "/wl-copy", "#!/bin/bash\ncat > \"$STUBS/copied\"\n", { mode: 0o755 })
  const row = Engine.run(":evil", { providers: ["emoji"], emoji: { onEnter: "paste" } }, { emojis: [{ e: evil, k: "evil" }] })[0]
  execFileSync("bash", ["-c", row.run.target], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH, STUBS: dir }) })
  const typed = fs.readFileSync(dir + "/typed", "utf8"), copied = fs.readFileSync(dir + "/copied", "utf8")
  const ran = ["pwned", "pwned2", "pwned3"].filter(f => fs.existsSync(dir + "/" + f))
  const ok = typed === evil && copied === evil && ran.length === 0
  fs.rmSync(dir, { recursive: true, force: true })
  console.log((ok ? "ok  " : "FAIL") + "  emoji is typed and copied as data" + (ran.length ? " (ran: " + ran.join(", ") + ")" : "")); if (!ok) fails++ }

// ai: the prompt goes to Omarchy's own launcher as one argument.
{ const fs = require("fs"), os = require("os"), { spawnSync } = require("child_process")
  const check = (name, ok, extra) => { console.log((ok ? "ok  " : "FAIL") + "  ai: " + name + (extra ? " → " + extra : "")); if (!ok) fails++ }
  const ai = (query, agent, settings) => Engine.run(query, Engine.deepMerge(config, { ai: settings || {} }), { agent: agent })
  const fb = { fallback: true }

  check("on by default", q("ai hi").some(r => r.provider === "ai") && Engine.mode("ai foo", config).label === "Agent")
  check("fallback is off by default", !ai("how do i rebase", "claude").some(r => r.provider === "ai"))
  { const own = Engine.deepMerge(config, { commands: config.commands.concat({ keyword: "ai", title: "My AI", open: "https://example.com/?q={q}" }) })
    const rows = Engine.run("ai hi", own, { agent: "claude" })
    check("a keyword command with the same word wins", rows[0].title === "My AI: hi" && !rows.some(r => r.provider === "ai" && r.run) && Engine.mode("ai hi", own).label === "My AI", rows[0].title) }

  check("keyword with a prompt", ai("ai why is wifi slow", "claude")[0].title === "Ask Claude Code: why is wifi slow")
  check("hands the prompt to the agent helper", (r => r.kind === "agent" && r.target === "hi there")(ai("ai hi there", "claude")[0].run))
  check("says it runs without asking", /without asking/.test(ai("ai hi", "codex")[0].subtitle), ai("ai hi", "codex")[0].subtitle)
  check("keyword alone asks for a prompt and runs nothing", ai("ai", "codex")[0].title === "Ask Codex…" && !ai("ai", "codex")[0].run)
  check("no default agent opens Omarchy's picker", ai("ai hello", "")[0].run.target === "omarchy-agent --pick")
  check("an unknown agent shows its id", ai("ai hi", "newagent")[0].title === "Ask newagent: hi")
  check("a damaged agent name counts as no agent", ["<b>x</b>", "claude code", "a".repeat(40), "-x", "$(id)"].every(a => ai("ai hi", a)[0].run.target === "omarchy-agent --pick"))
  check("a word starting with the keyword is not the keyword", !ai("aim high", "claude").some(r => r.provider === "ai" && r.run && r.score > 5))
  check("findable by name", ai("ask cla", "claude").some(r => r.title === "Ask Claude Code"))
  check("a custom keyword", ai("ask hi", "claude", { keyword: "ask" })[0].title === "Ask Claude Code: hi")
  check("fallback can be turned off", !ai("how do i rebase", "claude", { fallback: false }).some(r => r.provider === "ai" && r.run))
  check("one word gets no fallback", !ai("rebase", "claude", fb).some(r => r.provider === "ai" && r.run))
  { const rows = ai("how do i rebase", "claude", fb)
    check("fallback offers the agent first, then the chat sites", rows.map(r => r.title.split(":")[0]).join("|") === "Ask Claude Code|Ask ChatGPT|Ask Claude" && rows[1].section === "Chat websites", rows.map(r => r.title.split(":")[0]).join("|")) }
  check("fallback hides when anything else answers", (r => r[0].title === "4" && !r.some(x => x.provider === "ai"))(ai("2 + 2", "claude", fb)))
  check("mode chip", (Engine.mode("ai foo", config) || {}).label === "Agent" && !Engine.mode("aim foo", config))
  check("help topic", Engine.run("?ai", config, { agent: "claude" }).length === 2)
  { const rows = ai("ai what's 5 & 6?", "claude").filter(r => r.provider === "ai")
    check("chat sites follow the agent, in order", rows.map(r => r.title.split(":")[0]).join("|") === "Ask Claude Code|Ask ChatGPT|Ask Claude", rows.map(r => r.title.split(":")[0]).join("|"))
    check("chat prompt is URL-encoded", rows[1].run.kind === "open" && rows[1].run.target === "https://chatgpt.com/?q=what's%205%20%26%206%3F", rows[1].run.target) }
  check("chat sites get their own section", (r => r[0].section === "Agent" && r[1].section === "Chat websites" && !r[2].section && r[1].actionLabel === "Open website")(ai("ai hi", "claude")))
  check("chat sites show without a default agent", (r => r[0].title === "Choose a default agent…" && r[1].title === "Ask ChatGPT: hi")(ai("ai hi", "")))
  check("keyword alone lists no chat sites", ai("ai", "claude").filter(r => r.provider === "ai").length === 1)
  check("fallback needs a default agent", ai("how do i rebase", "", fb).length === 0)
  check("chats can be emptied", ai("ai hi", "claude", { chats: [] }).filter(r => r.provider === "ai").length === 1)

  // Run bin/commandbar-agent with stub Omarchy commands and record what reached them.
  const dir = fs.mkdtempSync(os.tmpdir() + "/commandbar-ai-")
  const stub = (name, body) => fs.writeFileSync(dir + "/" + name, "#!/bin/bash\n" + body + "\n", { mode: 0o755 })
  stub("omarchy-default-agent", "cat \"$STUBS/agent\" 2>/dev/null")
  stub("omarchy-cmd-missing", "[[ $1 != installed ]]")
  stub("omarchy-agent-prompt", "printf '%s\\n' \"$#\" \"$@\" > \"$STUBS/launched\"")
  stub("omarchy-agent", "printf '%s\\n' \"$@\" > \"$STUBS/picked\"")
  stub("notify-send", "printf '%s\\n' \"$@\" > \"$STUBS/notified\"")
  const helper = (agent, prompt) => {
    for (const f of ["launched", "picked", "notified"]) fs.rmSync(dir + "/" + f, { force: true })
    if (agent === null) fs.rmSync(dir + "/agent", { force: true }); else fs.writeFileSync(dir + "/agent", agent + "\n")
    const r = spawnSync(P + "bin/commandbar-agent", [prompt], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH, STUBS: dir }) })
    const read = f => fs.existsSync(dir + "/" + f) ? fs.readFileSync(dir + "/" + f, "utf8").replace(/\n$/, "").split("\n") : null
    return { status: r.status, launched: read("launched"), picked: read("picked"), notified: read("notified") }
  }
  const evil = "it's $(touch " + dir + "/pwned); `touch " + dir + "/pwned2` && rm -rf ~"
  { const got = helper("installed", ai("ai " + evil, "claude")[0].run.target).launched || []
    check("prompt arrives as one unchanged argument", got[0] === "1" && got[1] === evil, got.slice(1).join(" "))
    check("nothing in the prompt ran", !fs.existsSync(dir + "/pwned") && !fs.existsSync(dir + "/pwned2")) }
  { const r = helper("missing", "hi")
    check("an uninstalled agent says so in a notification", r.status === 1 && !r.launched && r.notified && r.notified.includes("missing isn't installed"), (r.notified || []).join(" | ")) }
  { const r = helper(null, "hi")
    check("no default agent opens the picker", !r.launched && !r.notified && r.picked && r.picked[0] === "--pick") }
  { const r = helper("<b>x</b>", "hi")
    check("a damaged agent name opens the picker, not a notification", !r.launched && !r.notified && r.picked && r.picked[0] === "--pick") }
  fs.rmSync(dir, { recursive: true, force: true }) }

// symbols, in the ":" search beside emoji
{ const top = x => q(x)[0]
  const ok = top(":em dash").icon === "—" && top(":em dash").copy === "—" && top(":degree").icon === "°" && top(":cmd").icon === "⌘"
    && top(":fire").icon === "🔥" && q(":arrow").some(r => r.group === "Symbols" && r.icon === "→")
    && top(":em dash").run.target === "omarchy-menu-emoji-insert '—'; printf %s '—' | wl-copy"
  console.log((ok ? "ok  " : "FAIL") + "  symbols → " + [":em dash", ":degree", ":cmd", ":fire"].map(x => top(x).icon).join(" ")); if (!ok) fails++ }
{ const r = Engine.run(":degree", { providers: ["emoji"] }, { emojis: [] })
  const ok = r[0].icon === "°" && r[r.length - 1].title === "Loading emoji…"
  console.log((ok ? "ok  " : "FAIL") + "  symbols are searched while emoji load"); if (!ok) fails++ }

// web addresses
expect("github.com", "Open github.com"); expect("localhost:3000", "Open localhost:3000"); expect("https://omarchy.org/news", "Open omarchy.org/news")
expect("www.example.co.uk/a?b=1", "Open www.example.co.uk/a?b=1"); expect("logo.ai", null); expect("Makefile.in", null)
{ const r = Engine.run(".unit", { providers: ["commands", "units"] }, {})
  const ok = r.some(x => x.title === "Convert units")
  console.log((ok ? "ok  " : "FAIL") + "  with files off, paths and dot words aren't held back"); if (!ok) fails++ }
 expect("192.168.1.1:8080", "Open 192.168.1.1:8080")
expect("readme.md", null); expect("script.sh", null); expect("e.g", null); expect("5.5", null); expect("v1.2", null)
expect("file:///etc/passwd", null); expect("javascript:alert(1)", null); expect("github.com is down", null)
expect("main.cc", null); expect("script.pl", null); expect("1.2.3.4", null); expect("1.2.3.4:8080", "Open 1.2.3.4:8080"); expect("10.0.0.1", "Open 10.0.0.1"); expect("300.1.1.1:80", null)
{ const t = ["github.com", "localhost:3000", "https://omarchy.org", "192.168.1.1"].map(x => q(x)[0].run)
  const ok = t.every(r => r.kind === "open" && /^https?:\/\/\S+$/.test(r.target)) && t[0].target === "https://github.com" && t[1].target === "http://localhost:3000"
  console.log((ok ? "ok  " : "FAIL") + "  addresses open as http(s) only → " + t.map(r => r.target).join(" | ")); if (!ok) fails++ }

// generators, checked against node's own crypto and Buffer
{ const crypto = require("crypto")
  const samples = ["hello", "Hello, World!", "ünïcödé ✓ 🔥", "a".repeat(55), "b".repeat(56), "c".repeat(64), "x".repeat(1000)]
  const bad = []
  for (const text of samples) for (const [word, algo] of [["md5", "md5"], ["sha1", "sha1"], ["sha256", "sha256"]]) {
    const got = q(word + " " + text)[0].title, want = crypto.createHash(algo).update(text, "utf8").digest("hex")
    if (got !== want) bad.push(word + " " + text.slice(0, 12))
  }
  for (const text of samples) {
    const enc = q("base64 " + text).find(r => /^Base64 of/.test(r.subtitle)).title
    if (enc !== Buffer.from(text, "utf8").toString("base64")) bad.push("base64 " + text.slice(0, 12))
    const dec = q("base64 " + Buffer.from(text, "utf8").toString("base64"))[0]
    if (dec.title !== text || dec.subtitle !== "Decoded from base64") bad.push("unbase64 " + text.slice(0, 12))
  }
  const ok = bad.length === 0
  console.log((ok ? "ok  " : "FAIL") + "  md5, sha1, sha256 and base64 match node's for " + samples.length + " texts" + (ok ? "" : " → " + bad.join(", "))); if (!ok) fails++ }
expect("base64 hello", "aGVsbG8="); expect("base64 aGVsbG8", "hello"); expect("urlencode a b&c", "a%20b%26c"); expect("urldecode a%20b+c", "a b c")
expect("urldecode %E0%A4%A", "Not valid URL encoding"); expect("sha256", /^Type the text/); expect("uuid x", null); expect("md5sum x", null)
{ const a = q("uuid")[0], b = q("guid")[0]
  const ok = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a.title) && a.copy === a.title && !a.run && a.title !== b.title
  console.log((ok ? "ok  " : "FAIL") + "  uuid → " + a.title); if (!ok) fails++ }
{ const a = q("uuid")[0].title, b = q("uuid")[0].title, c = (q("u"), q("uuid")[0].title)
  const ok = a === b && c !== a
  console.log((ok ? "ok  " : "FAIL") + "  a refresh keeps the uuid, typing it again makes a new one"); if (!ok) fails++ }
{ const r = Engine.run("guid", config, {})
  const ok = r.some(x => x.title === "Generating a UUID…") && r.every(x => !/^[0-9a-f]{8}-/.test(x.copy || ""))
  console.log((ok ? "ok  " : "FAIL") + "  without the kernel's UUID nothing made up is shown"); if (!ok) fails++ }
{ const id = require("fs").readFileSync("/proc/sys/kernel/random/uuid", "utf8").trim()
  const ok = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
  console.log((ok ? "ok  " : "FAIL") + "  the kernel's UUID is the form services/Uuids.qml accepts"); if (!ok) fails++ }
expect("constructor", null); expect("constructor x", null)
{ const r = Engine.run("sha256 x", { providers: ["commands", "generate"], commands: [{ keyword: "sha256", title: "Mine", open: "https://example.com/?q={q}" }] }, {})
  const ok = r.length === 1 && r[0].provider === "commands"
  console.log((ok ? "ok  " : "FAIL") + "  a keyword command of the same name wins over a generator"); if (!ok) fails++ }

// files, against a sample of what fd found
{ const found = { query: "invoice", list: ["/home/u/Downloads/Invoice-2026.pdf", "/home/u/Documents/Notes/invoice research.md", "/home/u/Work/Invoices/", "/home/u/Downloads/old/invoice.pdf"] }
  const asked = []
  const run = (x, files, extra) => Engine.run(x, Object.assign({}, config, extra || {}), { apps, emojis, files, home: "/home/u", requestFiles: w => asked.push(w) })
  const r = run(".invoice", found), titles = r.map(x => x.title)
  const ok1 = titles.join("|") === "invoice.pdf|Invoice-2026.pdf|Invoices|invoice research.md" && r[0].subtitle === "~/Downloads/old"
    && r[2].subtitle === "~/Work · folder" && r[2].run.target === "/home/u/Work/Invoices" && r[0].run.kind === "open" && asked.includes("invoice")
  console.log((ok1 ? "ok  " : "FAIL") + "  \".invoice\" → exact name, then shallow, folders opened without the slash → " + titles.join(" | ")); if (!ok1) fails++
  const ok2 = run("f invoice", found).map(x => x.title).join() === titles.join() && run(". invoice", found)[0].title === "invoice.pdf"
  console.log((ok2 ? "ok  " : "FAIL") + "  \"f invoice\" and \". invoice\" search too"); if (!ok2) fails++
  // While fd works on newer words, the last answer narrowed down to them stands in.
  const typing = run(".invoice re", found), waiting = run(".tax", found), none = run(".tax", { query: "tax", list: [] })
  const ok3 = typing.map(x => x.title).join() === "invoice research.md" && waiting[0].title === "Searching…" && !waiting[0].run && /^No file matches/.test(none[0].title)
  console.log((ok3 ? "ok  " : "FAIL") + "  narrowing while fd runs, then searching…, then no match → " + [typing[0].title, waiting[0].title, none[0].title].join(" | ")); if (!ok3) fails++
  const ok4 = run(".5*2", found)[0].title === "1" && run("f", found)[0].provider === "apps" && run("files", found)[0].title === "Files"
    && run(".", found)[0].title === "Type part of a file name" && run(".x", found)[0].title === "Type part of a file name" && run("...", found).length === 0
  console.log((ok4 ? "ok  " : "FAIL") + "  \".5*2\" stays maths, \"f\" and \"files\" stay apps"); if (!ok4) fails++
  const mine = run("f invoice", found, { commands: [{ keyword: "f", title: "Mine", open: "https://example.com/?q={q}" }] })
  const ok5 = mine[0].provider === "commands" && !mine.some(x => x.provider === "files") && Engine.mode("f x", Object.assign({}, config, { commands: [{ keyword: "f", title: "Mine", open: "x{q}" }] })).label === "Mine"
  console.log((ok5 ? "ok  " : "FAIL") + "  a keyword command called f keeps f"); if (!ok5) fails++
  const m = x => (Engine.mode(x, config) || {}).label || ""
  const ok6 = m(".invoice") === "Files" && m(".") === "Files" && m("f inv") === "Files" && m(". 2024 tax") === "Files" && m(".5") === "" && m("f") === ""
  console.log((ok6 ? "ok  " : "FAIL") + "  files chip → " + [m(".invoice"), m("f inv"), m(".5") || "none"].join(" | ")); if (!ok6) fails++
  // Help never starts a search.
  const before = asked.length; run("?files", found)
  const ok7 = asked.length === before
  console.log((ok7 ? "ok  " : "FAIL") + "  browsing ?files doesn't run fd"); if (!ok7) fails++
  const searched = asked.length, decimal = run(".5 km to m", found)
  const ok8 = m(".5 km to m") === "" && m(".5 usd to eur") === "" && decimal[0].title === "500 m" && !decimal.some(x => x.provider === "files") && asked.length === searched
  console.log((ok8 ? "ok  " : "FAIL") + "  \".5 km to m\" stays a conversion and doesn't run fd"); if (!ok8) fails++
  const dirs = []
  const dot = Engine.run(".bashrc", config, { apps, emojis, home: "/home/u", files: { query: "bashrc", list: ["/home/u/notes/bashrc-tips.md"] }, requestFiles: () => {}, requestFolder: d => dirs.push(d),
    folder: { dir: "/home/u/", list: ["/home/u/.bashrc", "/home/u/.config/", "/home/u/Downloads/"], missing: false } })
  const ok9 = dot.map(x => x.title).join("|") === ".bashrc|bashrc-tips.md" && dirs.includes("/home/u/")
  console.log((ok9 ? "ok  " : "FAIL") + "  \".bashrc\" finds the dotfile in the home folder → " + dot.map(x => x.title).join(" | ")); if (!ok9) fails++
  // ".jpeg" reads as an extension: names ending in it first. ". jpeg" is just a word.
  const pics = { query: "jpeg", list: ["/home/u/jpeg-exports/", "/home/u/notes/jpeg_vs_png.md", "/home/u/Pictures/beach.jpeg", "/home/u/jpeg"] }
  const ext = run(".jpeg", pics).map(x => x.title), word = run(". jpeg", pics).map(x => x.title)
  const ok10 = ext.join("|") === "jpeg|beach.jpeg|jpeg-exports|jpeg_vs_png.md" && word.join("|") === "jpeg|jpeg-exports|jpeg_vs_png.md|beach.jpeg"
    && run(".invoice", found).map(x => x.title).join() === titles.join()
  console.log((ok10 ? "ok  " : "FAIL") + "  \".jpeg\" puts .jpeg files first, \". jpeg\" doesn't → " + ext.join(" | ")); if (!ok10) fails++ }

// browsing files by path, against a sample folder
{ const home = "/home/u"
  const listing = { "/home/u/": ["/home/u/Downloads/", "/home/u/Documents/", "/home/u/.config/", "/home/u/notes.txt", "/home/u/.bashrc", "/home/u/docs.pdf"],
                    "/home/u/Downloads/": ["/home/u/Downloads/Invoice-2026.pdf", "/home/u/Downloads/old/", "/home/u/Downloads/My invoice.pdf", "/home/u/Downloads/zip.zip"],
                    "/": ["/bin/", "/etc/", "/home/"] }
  const asked = []
  const run = (x, dir) => Engine.run(x, config, { apps, emojis, home, requestFolder: d => asked.push(d),
    folder: dir === undefined ? null : (listing[dir] ? { dir, list: listing[dir], missing: false } : { dir, list: [], missing: true }) })
  const t = rows => rows.map(r => r.title).join("|")
  const home1 = run("~/", "/home/u/")
  const ok1 = t(home1) === "Open ~|Documents|Downloads|docs.pdf|notes.txt" && home1[0].run.target === "/home/u" && home1[0].section === "This folder" && home1[1].section === "In ~" && !home1[2].section
    && home1[2].complete === "~/Downloads/" && home1[2].run.target === "/home/u/Downloads" && !home1[3].complete && home1[3].run.target === "/home/u/docs.pdf"
    && asked.includes("/home/u/") && t(run("~", "/home/u/")) === t(home1)
  console.log((ok1 ? "ok  " : "FAIL") + "  \"~/\" → open this folder, then its contents, folders first, hidden ones left out → " + t(home1)); if (!ok1) fails++
  const ok2 = t(run("~/do", "/home/u/")) === "Documents|Downloads|docs.pdf" && t(run("~/.c", "/home/u/")) === ".config" && t(run("~/.", "/home/u/")) === ".config|.bashrc"
    && t(run("~/Downloads/inv", "/home/u/Downloads/")) === "Invoice-2026.pdf|My invoice.pdf" && run("~/Downloads/inv", "/home/u/Downloads/")[0].section === "In ~/Downloads" && run("~/Downloads/", "/home/u/Downloads/")[0].title === "Open ~/Downloads"
  console.log((ok2 ? "ok  " : "FAIL") + "  names that start with what's typed come first; a dot shows hidden ones → " + ["~/do", "~/.c", "~/."].map(x => t(run(x, "/home/u/"))).join(" · ")); if (!ok2) fails++
  const ok3 = run("~/Downloads/", "/home/u/")[0].title === "Reading ~/Downloads/…" && run("~/nope/", "/home/u/nope/")[0].title === "No folder ~/nope/"
    && /^Nothing in ~\/ starts with/.test(run("~/zzz", "/home/u/")[0].title) && t(run("/", "/")) === "bin|etc|home" && run("/", "/")[0].section === "In /" && run("/e", "/")[0].complete === "/etc/"
  console.log((ok3 ? "ok  " : "FAIL") + "  reading, missing folder, nothing matches, and / from the top"); if (!ok3) fails++
  const slow = Engine.run("~/net/", config, { apps, emojis, home, requestFolder: () => {}, folder: { dir: "/home/u/net/", list: [], missing: false, failed: true } })
  const ok3b = slow[0].title === "Couldn't read ~/net/"
  console.log((ok3b ? "ok  " : "FAIL") + "  a folder that timed out isn't called missing"); if (!ok3b) fails++
  const m = x => (Engine.mode(x, config) || {}).label || ""
  const ok4 = m("~/") === "Files" && m("~") === "Files" && m("/etc/") === "Files" && run("~foo", "/home/u/").every(r => r.provider !== "files")
    && run("~/.con", "/home/u/").every(r => r.provider === "files") && run("~/c", "/home/u/").every(r => r.provider === "files") && q("2/3")[0].title === "0.6666666667"
  console.log((ok4 ? "ok  " : "FAIL") + "  path chip, \"~foo\" isn't a path, no command rows while browsing, 2/3 stays maths"); if (!ok4) fails++ }

// bin/commandbar-cache, run against a throwaway HOME.
{ const fs = require("fs"), os = require("os"), { spawnSync } = require("child_process")
  const home = fs.mkdtempSync(os.tmpdir() + "/commandbar-home-"), dir = home + "/.cache/omarchy-commandbar"
  const cache = (args, input) => spawnSync("python3", [P + "bin/commandbar-cache"].concat(args), { input: input || "", env: Object.assign({}, process.env, { HOME: home }) })
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  cache: " + name); if (!ok) fails++ }
  const read = name => { const r = cache(["read", name]); return r.status === 0 ? r.stdout.toString() : null }

  check("a missing file reads as empty", read("last-query") === "")
  check("write then read", cache(["write", "last-query"], "brave").status === 0 && read("last-query") === "brave")
  check("the directory is private and the file is 0600", (fs.statSync(dir).mode & 0o777) === 0o700 && (fs.statSync(dir + "/last-query").mode & 0o777) === 0o600)
  check("JSON is written", cache(["write", "launches.json"], '{"firefox":3}').status === 0 && read("launches.json") === '{"firefox":3}')
  check("invalid JSON is refused and the old file kept", cache(["write", "launches.json"], "{nope").status === 1 && read("launches.json") === '{"firefox":3}')
  check("a write over the cap is refused", cache(["write", "last-query"], "x".repeat(4097)).status === 1 && read("last-query") === "brave")
  check("a rates download over 256 KiB is refused", cache(["write", "rates.json"], '"' + "x".repeat(256 * 1024) + '"').status === 1)
  check("unknown files are refused", cache(["read", "../../.bashrc"]).status === 2 && cache(["write", "other.json"], "{}").status === 2)

  fs.writeFileSync(dir + "/launches.json", "{" + " ".repeat(64 * 1024) + "}")
  check("an oversized file is refused without being read", read("launches.json") === null)

  const target = home + "/target"
  fs.writeFileSync(target, "precious")
  fs.rmSync(dir + "/last-query"); fs.symlinkSync(target, dir + "/last-query")
  check("a symlink is neither read nor written through", read("last-query") === null && cache(["write", "last-query"], "evil").status === 1 && fs.readFileSync(target, "utf8") === "precious")
  fs.rmSync(dir + "/last-query"); fs.linkSync(target, dir + "/last-query")
  check("a hard link is neither read nor written through", read("last-query") === null && cache(["write", "last-query"], "evil").status === 1 && fs.readFileSync(target, "utf8") === "precious")
  fs.rmSync(dir + "/last-query")

  fs.chmodSync(dir, 0o777)
  check("a directory others can write to is refused", read("last-query") === null)
  fs.chmodSync(dir, 0o700)
  fs.rmSync(dir, { recursive: true }); fs.symlinkSync(home, dir)
  check("a symlinked directory is refused", read("last-query") === null)
  check("no temporary files are left behind", fs.readdirSync(home).every(f => !f.endsWith(".tmp")))
  fs.rmSync(home, { recursive: true, force: true }) }

// The fd scripts in services/Files.qml, run the way the shell runs them.
{ const fs = require("fs"), os = require("os"), { spawnSync } = require("child_process")
  const qml = fs.readFileSync(P + "services/Files.qml", "utf8")
  const script = name => eval(qml.match(new RegExp("readonly property string " + name + ":\\n((?:    .*\\n)+?)(?=  //|\\n)"))[1])
  const home = fs.mkdtempSync(os.tmpdir() + "/commandbar-files-")
  const run = (name, env) => spawnSync("bash", ["-c", script(name)], { env: Object.assign({}, process.env, { HOME: home }, env) })
  const lines = r => r.stdout.toString().split("\n").filter(l => l)
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  files: " + name); if (!ok) fails++ }
  fs.mkdirSync(home + "/Docs"); fs.writeFileSync(home + "/Docs/Tax Return 2024.PDF", ""); fs.writeFileSync(home + "/Docs/.hidden", "")
  fs.mkdirSync(home + "/a\n/elsewhere", { recursive: true }); fs.writeFileSync(home + "/a\n/elsewhere/secret.pdf", "")

  check("every word has to be in the name, any case", JSON.stringify(lines(run("searchScript", { COMMANDBAR_WORDS: "return\ntax" }))) === JSON.stringify([home + "/Docs/Tax Return 2024.PDF"]))
  check("a newline in a folder's name can't pass off another path", lines(run("searchScript", { COMMANDBAR_WORDS: "secret" })).length === 0)
  const docs = run("browseScript", { COMMANDBAR_DIR: home + "/Docs/" })
  check("a folder lists its entries, hidden ones too", docs.status === 0 && JSON.stringify(lines(docs).sort()) === JSON.stringify([home + "/Docs/.hidden", home + "/Docs/Tax Return 2024.PDF"]))
  check("a newline in a name is dropped when browsing", lines(run("browseScript", { COMMANDBAR_DIR: home + "/" })).every(l => l.indexOf(home + "/a") !== 0))
  check("a missing folder exits 1", run("browseScript", { COMMANDBAR_DIR: home + "/nope/" }).status === 1)
  // A stand-in fd gives the names in a set order, with the weak matches first.
  const bin = home + "/bin"; fs.mkdirSync(bin)
  fs.writeFileSync(bin + "/fd", '#!/bin/sh\ncat "$FD_LIST"\n', { mode: 0o755 })
  const search = (words, list, env) => {
    fs.writeFileSync(home + "/list", list.map(p => p + "\0").join(""))
    return lines(run("searchScript", Object.assign({ COMMANDBAR_WORDS: words.join("\n"), FD_LIST: home + "/list", PATH: bin + ":" + process.env.PATH }, env))) }
  const shown = (q, needle, list) => Engine.run(q, config, { apps, emojis, home: "/home/u", files: { query: needle, list }, requestFiles: () => {} }).map(r => r.run && r.run.target)
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i))
  const weak = many(1000, i => "/home/u/a/myreport" + i + ".txt")
  check("a strong match after 1000 weak ones is found and comes first", shown(".report", "report", search(["report"], weak.concat("/home/u/z/deep/er/report.pdf")))[0] === "/home/u/z/deep/er/report.pdf")
  check("among equal matches the shallowest is kept", shown(".report", "report", search(["report"], weak.concat("/home/u/myreport.txt")))[0] === "/home/u/myreport.txt")
  // Every kind of match, more of each than is kept, worst first.
  const mixed = [].concat(...["xpdf", "a pdf b", "a.pdf", "pdf notes", "pdf.x.pdf", "x.pdf.pdfs", "éPDF", "apdf-pdf", ".pdfrc"].map(name =>
    many(120, i => "/home/u/" + "d/".repeat(3 + (119 - i) % 4) + (119 - i) + "/" + name + (i % 7 ? "" : "/")))).concat(many(80, i => "/home/u/q/" + (80 - i) + "/pdf"))
  const kept = search(["pdf"], mixed), noWhole = mixed.filter(p => !/\/pdf$/.test(p)), kept2 = search(["pdf"], noWhole)
  check("what's shown is the same as ranking every match", [".pdf", ". pdf", "f pdf"].every(q =>
    JSON.stringify(shown(q, "pdf", kept)) === JSON.stringify(shown(q, "pdf", mixed)) && JSON.stringify(shown(q, "pdf", kept2)) === JSON.stringify(shown(q, "pdf", noWhole))))
  check("at most 300 paths are kept", kept.length <= 300 && kept2.length <= 300 && new Set(kept).size === kept.length)
  // Letters outside ASCII: awk and the provider have to count and lower them alike.
  const locales = ["C", "C.UTF-8"]
  const same = list => locales.every(LC_ALL => JSON.stringify(shown(".pdf", "pdf", search(["pdf"], list, { LC_ALL }))) === JSON.stringify(shown(".pdf", "pdf", list)))
  check("accents and emoji in names don't change what's shown", ["é", "日", "😀"].every(c =>
    same([].concat(...many(60, i => ["/home/u/pdf-" + c.repeat(4) + (100 + i), "/home/u/pdf-" + "x".repeat(5) + (100 + i)])))))
  check("names with a dotted capital I don't crowd out real matches", locales.every(LC_ALL =>
    shown(".invoice", "invoice", search(["invoice"], many(60, i => "/home/u/\u0130NVOICE" + i).concat("/home/u/deep/er/invoice 2026"), { LC_ALL })).join() === "/home/u/deep/er/invoice 2026"))
  const odd = "/home/u/z/a+(b)[c].txt"
  check("typed symbols and backslashes are plain text", search(["+(b)["], weak.concat(odd)).join() === odd && search(["\\n"], weak.concat("/home/u/x\\n.txt")).join() === "/home/u/x\\n.txt")
  check("neither the words nor the folder are in the arguments", !/tax|Docs/i.test(script("searchScript") + script("browseScript")))
  fs.rmSync(home, { recursive: true, force: true }) }

// A Text left on AutoText reads markup like <img src=…> in a folder name as rich text.
{ const fs = require("fs")
  const files = ["CommandBar.qml"].concat(fs.readdirSync(P + "ui").filter(f => f.endsWith(".qml")).map(f => "ui/" + f))
  const loose = []
  for (const file of files) {
    const blocks = fs.readFileSync(P + file, "utf8").split(/^\s*Text \{$/m).slice(1).map(b => b.slice(0, b.search(/^\s*\}$/m)))
    for (const b of blocks) {
      const text = (b.match(/^\s*text: (.*)$/m) || [])[1]
      if (text && !/^"[^"]*"$/.test(text) && !/textFormat: Text\.PlainText/.test(b)) loose.push(file + ": " + text)
    }
  }
  console.log((loose.length ? "FAIL" : "ok  ") + "  qml: every Text showing data is plain text" + (loose.length ? "   " + loose.join(", ") : ""))
  if (loose.length) fails++ }

// bookmarks: fuzzy search, the "b " mode, and what's mixed into other results
{ const marks = [
    { title: "GitHub Issues", url: "https://github.com/issues", folder: "Dev", profile: "Default" },
    { title: "Team Wiki", url: "https://wiki.example.com/", folder: "", profile: "Default" },
    { title: "Rust docs", url: "https://doc.rust-lang.org/std/", folder: "Dev / Rust", profile: "Work" },
    { title: "", url: "https://example.org/untitled", folder: "", profile: "Default" }
  ]
  const bq = query => Engine.run(query, config, { bookmarks: marks, browserName: "Brave", apps, windows: openWindows, now })
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  bookmarks: " + name); if (!ok) fails++ }
  const all = bq("b ")
  check("\"b \" lists every bookmark, in the browser's order", all.length === 4 && all[0].title === "GitHub Issues" && all[0].section === "Brave bookmarks")
  check("\"b \" is the Bookmarks mode", Engine.mode("b gh", config).label === "Bookmarks" && Engine.mode("brave", config) === null)
  check("spread-out letters match: \"b gh iss\"", bq("b gh iss")[0].title === "GitHub Issues")
  check("words match in any order: \"b docs rust\"", bq("b docs rust")[0].title === "Rust docs")
  check("the address and folder are searched too", bq("b rust-lang")[0].title === "Rust docs" && bq("b dev")[0].subtitle.indexOf("Dev") !== -1)
  check("no title shows the address", bq("b untitled")[0].title === "example.org/untitled")
  check("Enter opens the address, copy gives it", (r => r.run.kind === "open" && r.run.target === "https://github.com/issues" && r.copy === r.run.target)(bq("b gh iss")[0]))
  check("nothing matching lists nothing", bq("b zzqx").length === 0)
  check("\"b …\" keeps apps and windows out", bq("b brave").every(r => r.provider === "bookmarks"))
  check("clear matches mix in under apps", (rows => rows.some(r => r.provider === "bookmarks" && r.title === "Team Wiki" && r.score < 70))(bq("wiki")))
  check("loose matches stay out of mixed results", bq("gis").every(r => r.provider !== "bookmarks") && bq("wi").every(r => r.provider !== "bookmarks"))
  check("brave still opens Brave first", bq("brave")[0].title === "Brave")
  check("no bookmarks (no browser, helper failed) lists nothing", Engine.run("b x", config, { bookmarks: [], browserName: "" }).length === 0
    && Engine.run("b ", config, {}).length === 0 && Engine.run("wiki", config, { apps }).every(r => r.provider !== "bookmarks"))
  // Bookmarks.qml puts a new list in place of the old one, here the same length and in the same order
  const titles = (q, list) => Engine.run(q, config, { bookmarks: list, browserName: "Brave", now }).map(r => r.title).join()
  const renamed = marks.map(m => m.title === "Team Wiki" ? Object.assign({}, m, { title: "Handbook", url: "https://handbook.example.com/" }) : m)
  check("a new list is searched by its own text, not the last one's", titles("b wiki", marks) === "Team Wiki" && titles("b wiki", renamed) === ""
    && titles("b handbook", renamed) === "Handbook" && titles("b wiki", marks) === "Team Wiki")
  check("searching adds nothing to the bookmarks", marks.every(m => Object.keys(m).join() === "title,url,folder,profile"))
  const off = Object.assign({}, config, { bookmarks: { inGlobalSearch: false } })
  const offq = query => Engine.run(query, off, { bookmarks: marks, browserName: "Brave", apps, windows: openWindows, now })
  check("inGlobalSearch: false keeps them out of normal search", offq("wiki").every(r => r.provider !== "bookmarks"))
  check("inGlobalSearch: false still lists them after \"b \"", offq("b wiki")[0].title === "Team Wiki")
  check("inGlobalSearch is on by default", config.bookmarks.inGlobalSearch === true)
  const without = Object.assign({}, config, { providers: config.providers.filter(p => p !== "bookmarks") })
  check("with bookmarks off, \"b …\" doesn't hide apps", Engine.run("b brave", without, { apps, windows: openWindows, now }).some(r => r.provider === "apps")
    && Engine.mode("b brave", without) === null)
  const bcmd = Object.assign({}, config, { commands: config.commands.concat([{ keyword: "b", title: "Search Bing", open: "https://www.bing.com/search?q={q}" }]) })
  const bc = Engine.run("b wiki", bcmd, { bookmarks: marks, browserName: "Brave", apps, windows: openWindows, now })
  check("your own \"b\" keyword wins over the mode", Engine.mode("b wiki", bcmd).label === "Search Bing"
    && bc[0].title === "Search Bing: wiki" && bc.every(r => r.provider !== "bookmarks")) }

// bin/commandbar-bookmarks: reads Chromium and Firefox profiles from a scratch home
{ const fs = require("fs"), os = require("os"), { spawnSync } = require("child_process")
  const home = fs.mkdtempSync(os.tmpdir() + "/commandbar-bookmarks-")
  const env = Object.assign({}, process.env, { HOME: home, XDG_CONFIG_HOME: "", XDG_DATA_HOME: home + "/share", XDG_DATA_DIRS: home + "/none" })
  const run = id => spawnSync("python3", [P + "bin/commandbar-bookmarks", id], { env, maxBuffer: 64 * 1024 * 1024 })
  const read = id => JSON.parse(run(id).stdout.toString())
  const cacheDir = home + "/.cache/omarchy-commandbar", cacheFile = cacheDir + "/bookmarks.json"
  const copies = () => fs.readdirSync(cacheDir).filter(n => n.startsWith("places-"))
  const check = (name, ok) => { console.log((ok ? "ok  " : "FAIL") + "  bookmarks helper: " + name); if (!ok) fails++ }

  const brave = home + "/.config/BraveSoftware/Brave-Browser"
  const node = (name, url) => ({ type: "url", name, url })
  fs.mkdirSync(brave + "/Default", { recursive: true }); fs.mkdirSync(brave + "/Profile 1")
  fs.writeFileSync(brave + "/Local State", JSON.stringify({ profile: { info_cache: { "Default": { name: "Personal" }, "Profile 1": { name: "Work" } } } }))
  fs.writeFileSync(brave + "/Default/Bookmarks", JSON.stringify({ roots: {
    bookmark_bar: { type: "folder", name: "Bookmarks bar", children: [node("GitHub", "https://github.com/"),
      { type: "folder", name: "Dev", children: [node("Docs", "https://docs.example.com/"), node("Script", "javascript:alert(1)")] }] },
    other: { type: "folder", name: "Other bookmarks", children: [node("GitHub again", "https://github.com/"), node("Files", "file:///etc/passwd")] } } }))
  fs.writeFileSync(brave + "/Profile 1/Bookmarks", JSON.stringify({ roots: { bookmark_bar: { type: "folder", children: [node("Jira", "https://jira.example.com/")] } } }))
  const b = read("brave-browser.desktop")
  check("Chromium: every profile, named from Local State", b.name === "Brave" && b.bookmarks.map(x => x.title).join("|") === "GitHub|Docs|Jira"
    && b.bookmarks[1].folder === "Dev" && b.bookmarks[2].profile === "Work")
  check("only http(s), each address once", b.bookmarks.every(x => /^https?:/.test(x.url)) && new Set(b.bookmarks.map(x => x.url)).size === b.bookmarks.length)

  // Half an emoji (a lone surrogate), which UTF-8 can't hold. JSON.stringify writes it as \\ud83d, like a browser's file can.
  const chrome = home + "/.config/google-chrome"
  fs.mkdirSync(chrome + "/Default", { recursive: true })
  fs.writeFileSync(chrome + "/Local State", JSON.stringify({ profile: { info_cache: { "Default": { name: "Me\ud83d" } } } }))
  fs.writeFileSync(chrome + "/Default/Bookmarks", JSON.stringify({ roots: { bookmark_bar: { type: "folder", children: [
    { type: "folder", name: "Fun\ude00", children: [node("Half \ud83d", "https://half.example/\ud83d")] }, node("Whole \ud83d\ude00", "https://whole.example/")] } } }))
  const half = run("google-chrome.desktop")
  check("half an emoji is replaced, and every bookmark still loads", half.status === 0 && half.stdout.toString() !== ""
    && JSON.parse(half.stdout).bookmarks.map(x => [x.title, x.url, x.folder, x.profile].join(" ")).join("|")
      === "Half \ufffd https://half.example/\ufffd Fun\ufffd Me\ufffd|Whole \ud83d\ude00 https://whole.example/  Me\ufffd")
  check("a list that had half an emoji is cached", JSON.parse(fs.readFileSync(cacheFile, "utf8")).result.name === "Chrome")
  read("brave-browser.desktop")   // puts Brave's list back in the cache for the checks below

  // the cache: reused while the files are unchanged, reread when one changes
  const saved = JSON.parse(fs.readFileSync(cacheFile, "utf8"))
  check("the result is cached privately", saved.result.name === "Brave" && (fs.statSync(cacheFile).mode & 0o777) === 0o600)
  saved.result.bookmarks = [{ title: "From the cache", url: "https://cached.example/", folder: "", profile: "" }]
  fs.writeFileSync(cacheFile, JSON.stringify(saved))
  check("unchanged files are not read again", read("brave-browser.desktop").bookmarks[0].title === "From the cache")
  fs.writeFileSync(brave + "/Profile 1/Bookmarks", JSON.stringify({ roots: { bookmark_bar: { type: "folder", children: [node("Jira", "https://jira.example.com/"), node("New", "https://new.example.com/")] } } }))
  check("a changed bookmarks file is read again", read("brave-browser.desktop").bookmarks.map(x => x.title).join("|") === "GitHub|Docs|Jira|New")
  fs.mkdirSync(brave + "/Profile 2"); fs.writeFileSync(brave + "/Profile 2/Bookmarks", JSON.stringify({ roots: { other: { type: "folder", name: "Other", children: [node("Two", "https://two.example.com/")] } } }))
  check("a new profile is read", read("brave-browser.desktop").bookmarks.some(x => x.title === "Two"))
  fs.writeFileSync(cacheFile, "not json")
  check("a broken cache file is replaced", read("brave-browser.desktop").bookmarks.length === 5 && JSON.parse(fs.readFileSync(cacheFile, "utf8")).result.name === "Brave")

  const ff = home + "/.mozilla/firefox", prof = ff + "/abc.default-release"
  fs.mkdirSync(prof, { recursive: true })
  fs.writeFileSync(ff + "/profiles.ini", "[Profile0]\nName=default-release\nIsRelative=1\nPath=abc.default-release\nDefault=1\n")
  spawnSync("python3", ["-c", `import sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.executescript("""
CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT);
CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);
INSERT INTO moz_places VALUES (1, 'https://mozilla.org/'), (2, 'place:sort=8');
INSERT INTO moz_bookmarks VALUES (10, 2, NULL, 1, 'toolbar', 0), (11, 1, 1, 10, 'Mozilla', 1), (12, 1, 2, 10, 'Recent', 2);
""")
c.commit()`, prof + "/places.sqlite"])
  const f = read("firefox.desktop")
  check("Firefox: places.sqlite, place: queries left out", f.name === "Firefox" && f.bookmarks.length === 1 && f.bookmarks[0].title === "Mozilla" && f.bookmarks[0].url === "https://mozilla.org/")
  check("Firefox: the copy is removed from the cache folder", copies().length === 0)
  check("Firefox: nothing written outside the cache folder", fs.readdirSync(prof).join() === "places.sqlite")

  // current Zen and new Firefox 147+ installs keep profiles under ~/.config
  const places = (db, title, url) => spawnSync("python3", ["-c", `import sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.executescript("""
CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT);
CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);
INSERT INTO moz_bookmarks VALUES (10, 2, NULL, 1, 'toolbar', 0);
""")
c.execute("INSERT INTO moz_places VALUES (1, ?)", (sys.argv[3],))
c.execute("INSERT INTO moz_bookmarks VALUES (11, 1, 1, 10, ?, 1)", (sys.argv[2],))
c.commit()`, db, title, url])
  const zen = home + "/.config/zen", zprof = zen + "/xyz.Default (release)"
  fs.mkdirSync(zprof, { recursive: true })
  fs.writeFileSync(zen + "/profiles.ini", "[Profile0]\nName=Default (release)\nIsRelative=1\nPath=xyz.Default (release)\nDefault=1\n")
  places(zprof + "/places.sqlite", "Zen docs", "https://docs.zen-browser.app/")
  check("Zen: profiles under ~/.config/zen", (r => r.name === "Zen" && r.bookmarks.length === 1 && r.bookmarks[0].title === "Zen docs")(read("zen.desktop")))
  const xff = home + "/.config/mozilla/firefox", xprof = xff + "/new.default-release"
  fs.mkdirSync(xprof, { recursive: true })
  fs.writeFileSync(xff + "/profiles.ini", "[Profile0]\nName=default-release\nIsRelative=1\nPath=new.default-release\nDefault=1\n")
  places(xprof + "/places.sqlite", "New Firefox", "https://new.mozilla.org/")
  check("Firefox: ~/.config/mozilla/firefox comes before ~/.mozilla/firefox", read("firefox.desktop").bookmarks.map(x => x.title).join() === "New Firefox")
  fs.rmSync(home + "/.config/mozilla", { recursive: true })
  check("Firefox: ~/.mozilla/firefox when there's no XDG profile folder", read("firefox.desktop").bookmarks.map(x => x.title).join() === "Mozilla")

  // size limits
  fs.truncateSync(prof + "/places.sqlite", 256 * 1024 * 1024 + 1)   // sparse, and still a valid database
  check("Firefox: a database over the size cap is left out", (r => r.status === 0 && JSON.parse(r.stdout).bookmarks.length === 0)(run("firefox.desktop")))
  check("Firefox: no copy of it is left", copies().length === 0)
  fs.rmSync(prof + "/places.sqlite")
  spawnSync("python3", ["-c", `import sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.executescript("""
CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT);
CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);
""")
c.execute("INSERT INTO moz_bookmarks VALUES (1, 2, NULL, 0, ?, 0)", ("f" * 5000,))
c.execute("INSERT INTO moz_places VALUES (1, ?)", ("https://long.example/" + "x" * 5000,))
c.execute("INSERT INTO moz_bookmarks VALUES (2, 1, 1, 1, 'Long address', 0)")
for i in range(10, 20100):
    c.execute("INSERT INTO moz_places VALUES (?, ?)", (i, "https://e.com/%d" % i))
    c.execute("INSERT INTO moz_bookmarks VALUES (?, 1, ?, 1, ?, ?)", (i, i, "t" * 400, i))
c.commit()`, prof + "/places.sqlite"])
  const many = read("firefox.desktop").bookmarks
  check("Firefox: the list stays within its size, oldest first, with names cut", many.length > 5000 && many.length <= 20000 && many[0].url === "https://e.com/10"
    && many.every(x => x.title.length === 300 && x.folder.length === 300))
  check("Firefox: the copy is removed when reading stops early", copies().length === 0)

  const vivaldi = home + "/.config/vivaldi", marksFile = p => vivaldi + "/" + p + "/Bookmarks"
  const bar = children => JSON.stringify({ roots: { bookmark_bar: { type: "folder", children } } })
  const nodes = (n, from, pad) => Array.from({ length: n }, (_, i) => node("n" + (from + i), "https://e.com/" + (from + i) + pad))
  fs.mkdirSync(vivaldi + "/Default", { recursive: true }); fs.mkdirSync(vivaldi + "/Profile 1")
  fs.writeFileSync(marksFile("Default"), bar([node("Too big", "https://big.example/")]) + " ".repeat(32 * 1024 * 1024))   // valid JSON
  fs.writeFileSync(marksFile("Profile 1"), bar([node("Small", "https://small.example/")]))
  check("Chromium: a file over the size cap is left out, other profiles are kept", read("vivaldi.desktop").bookmarks.map(x => x.title).join() === "Small")
  fs.writeFileSync(marksFile("Default"), bar(nodes(15000, 0, ""))); fs.writeFileSync(marksFile("Profile 1"), bar(nodes(15000, 15000, "")))
  const capped = read("vivaldi.desktop").bookmarks
  check("at most 20,000 bookmarks over all profiles, in order", capped.length === 20000 && capped[0].title === "n0" && capped[19999].title === "n19999")
  fs.writeFileSync(marksFile("Default"), bar(nodes(15000, 0, "/" + "é".repeat(1000))))
  const large = run("vivaldi.desktop")
  check("the output stays under 6 MB or so, counted in bytes", large.stdout.length > 5e6 && large.stdout.length < 6.5 * 1024 * 1024)
  check("a list at the size limit is still cached", JSON.parse(fs.readFileSync(cacheFile, "utf8")).result.bookmarks.length === JSON.parse(large.stdout).bookmarks.length)
  const deep = (d, leaf) => d ? { type: "folder", name: "d".repeat(400), children: [deep(d - 1, leaf)] } : leaf
  fs.writeFileSync(marksFile("Default"), bar([deep(50, node("Deep", "https://deep.example/"))])); fs.rmSync(marksFile("Profile 1"))
  check("long nested folder names are cut", (l => l.length === 1 && l[0].folder.length === 300)(read("vivaldi.desktop").bookmarks))

  fs.writeFileSync(prof + "/places.sqlite", "this is not a database")
  const broken = run("firefox.desktop"), bj = JSON.parse(broken.stdout.toString())
  check("Firefox: an unreadable database lists nothing, without failing", broken.status === 0 && bj.bookmarks.length === 0)
  check("Firefox: the copy is removed when reading fails", copies().length === 0)
  const stale = cacheDir + "/places-leftover", fresh = cacheDir + "/places-inuse"
  fs.mkdirSync(stale); fs.writeFileSync(stale + "/places.sqlite", "x"); fs.mkdirSync(fresh)
  const old = new Date(Date.now() - 3600e3); fs.utimesSync(stale, old, old)
  fs.appendFileSync(prof + "/places.sqlite", "!"); run("firefox.desktop")
  check("Firefox: copies left by a killed run are swept, ones in use are kept", copies().join() === "places-inuse")
  fs.rmSync(fresh, { recursive: true })
  fs.rmSync(ff + "/profiles.ini")
  check("Firefox: no profiles lists nothing", (r => r.status === 0 && JSON.parse(r.stdout).bookmarks.length === 0)(run("firefox.desktop")))

  fs.mkdirSync(home + "/share/applications", { recursive: true })
  fs.writeFileSync(home + "/share/applications/my-browser.desktop", "[Desktop Entry]\nExec=brave-browser %U\n")
  check("a wrapper entry is followed to its browser", read("my-browser.desktop").name === "Brave")
  fs.writeFileSync(home + "/share/applications/env-browser.desktop", "[Desktop Entry]\nExec=env FOO=1 BAR=\"a b\" brave-browser %U\n")
  check("an entry run through env is followed to its browser", read("env-browser.desktop").name === "Brave")
  check("an unknown browser lists nothing", (r => r.name === "" && r.bookmarks.length === 0)(read("lynx.desktop")))
  fs.rmSync(cacheDir, { recursive: true }); fs.writeFileSync(cacheDir, "a file where the cache folder should be")
  check("an unusable cache folder still lists bookmarks", (r => r.status === 0 && JSON.parse(r.stdout).bookmarks.length === 5)(run("brave-browser.desktop")))
  check("nothing written to the plugin folder", !fs.existsSync(P + "bin/__pycache__"))
  fs.rmSync(home, { recursive: true, force: true }) }


// ---------------------------------------------------------------- clipboard history
// lib/Clip.js and providers/clipboard.js, against entries shaped like the helper's.
{ const Clip = load(P + "lib/Clip.js")
  const check = (name, ok, extra) => { console.log((ok ? "ok  " : "FAIL") + "  clipboard: " + name + (extra ? " → " + extra : "")); if (!ok) fails++ }
  const t = (i, text, more) => Object.assign({ i, key: "k" + i, type: "text", text, length: text.length, lines: text.split("\n").length }, more || {})
  const data = { stamp: "s", available: true, problem: "", pins: [t(-1, "ssh rav@host -p 2222", { key: "kpin" })], entries: [
    t(0, "Thanks for the PR, two small things"), t(1, "#E6A347"), t(2, "https://github.com/Saikomantisu/omarchy-commandbar/pull/4"),
    t(3, "file:///home/u/Documents/invoice.pdf", { type: "file", paths: ["/home/u/Documents/invoice.pdf"] }),
    t(4, '{"id":12345678901234567890,"tags":["a"]}'), t(5, "rgb(30, 30, 46)"), t(6, "mailto:hello@example.com?attach=/etc/passwd"),
    { i: 7, key: "k7", type: "image", mime: "image/png", path: "/s/clipboard-images/x.png", width: 640, height: 360, bytes: 213000 },
    t(8, "ssh rav@host -p 2222", { key: "kpin" }), t(9, "x".repeat(2000), { length: 9000, lines: 1 }), t(10, "invoice for december, deploy notes")] }
  const entries = Clip.build(data, null)
  const by = i => entries.find(e => e.i === i)
  check("kinds", [0, 1, 2, 3, 4, 5, 6, 7, 9].map(i => by(i).kind).join() === "text,colour,link,file,code,colour,text,image,text", [0, 1, 2, 3, 4, 5, 6, 7, 9].map(i => by(i).kind).join())
  // Left out on purpose: the marketplace check reads the word as a request for administrator rights.
  check("one-line commands are code, except sudo ones", ["git status", "pacman -Q", "$ ls"].every(c => Clip.looksLikeCode(c, true)) && !Clip.looksLikeCode("sudo pacman -Syu", true) && !Clip.looksLikeCode("gitea is up", true))
  check("pins come first, and a pinned entry is listed once", entries[0].pinned && entries[0].key === "kpin" && entries.filter(e => e.key === "kpin").length === 1)
  check("rows say what each is", by(1).subtitle === "Colour · rgb(230, 163, 71)" && by(2).subtitle === "Link · github.com" && by(7).title === "Image, 640 × 360" && by(5).subtitle === "Colour · #1e1e2e")
  check("details", JSON.stringify(Clip.details(by(1)).map(d => d.value)) === '["Colour","#e6a347","rgb(230, 163, 71)","hsl(35, 76%, 59%)"]', Clip.details(by(1)).map(d => d.value).join(" | "))
  check("second actions", Clip.secondary(by(2)).label === "Open" && Clip.secondary(by(1)).label === "Copy as RGB" && Clip.otherColourFormat(by(1)) === "rgb(230, 163, 71)"
    && Clip.otherColourFormat(by(5)) === "#1e1e2e" && Clip.secondary(by(3)).label === "Show in folder" && Clip.secondary(by(4)).id === "tidy" && Clip.secondary(by(0)) === null)
  check("a long entry asks for its preview, a short one doesn't", Clip.needsPreview(by(9)) && !Clip.needsPreview(by(0)) && Clip.needsPreview(by(4)) && !Clip.needsPreview(by(7)))
  check("Tab and Shift+Tab go through the kinds", Clip.nextFilter("all", 1) === "text" && Clip.nextFilter("all", -1) === "image" && Clip.nextFilter("image", 1) === "all")
  // What can't be shown: control characters, escapes and every character that reorders or hides text.
  const nasty = "a\u001b[31mb\u202ec\u2066d\u200be\u2028f\ufeffg\u0000h\u0085i\udb40\udc41j\r\nk"
  check("control, escape and bidi characters are taken out", Clip.clean(nasty) === "a[31mbcdefghij\nk", JSON.stringify(Clip.clean(nasty)))
  check("links: only plain http(s) and mailto", ["https://github.com/x", "http://localhost:3000/a?b=1", "mailto:a@b.co"].every(Clip.safeLink)
    && !["javascript:alert(1)", "file:///etc/passwd", "https://github.com@evil.example/", "mailto:a@b.co?attach=/etc/passwd", "https://a b.com", "https://x.com/\"onmouseover", "data:text/html,x", "https://x.com/\nmore"].some(Clip.safeLink))
  check("colours", Clip.parseColour("#fff").r === 255 && Clip.parseColour("hsl(120 100% 50%)").g === 255 && !Clip.parseColour("#ggg") && !Clip.parseColour("rgb(1,2)"))
  const before = Clip.build(data, null), again = Clip.build(data, before)
  check("a reread reuses what was worked out", again[3] === before[3] && again.length === before.length)

  const cfg = Engine.deepMerge(config, {})
  const svc = (extra) => Object.assign({ rates, zones, now, emojis, apps, launches, clipboard: { loaded: true, available: true, problem: "", entries } }, extra || {})
  const run = (query, extra, c) => Engine.run(query, c || cfg, svc(extra))
  const all = run("v ")
  check("\"v \" lists every entry, pins first", all.length === entries.length && all[0].section === "Pinned" && all[1].section === "Recent" && all.every(r => r.clip && r.actionLabel === "Paste"))
  check("\"v \" is the Clipboard mode", (Engine.mode("v x", cfg) || {}).id === "clipboard" && Engine.mode("vim", cfg) === null)
  check("words in any order", run("v december invoice").map(r => r.clip.i).join() === "10")
  check("a kind filter", run("v ", { clipFilter: "colour" }).map(r => r.clip.i).join() === "1,5" && run("v invoice", { clipFilter: "file" }).map(r => r.clip.i).join() === "3")
  check("nothing else answers in clipboard mode", run("v 2+2").length === 1 && run("v 2+2")[0].title.indexOf("Nothing in your clipboard") === 0 && run("v lock").every(r => r.provider === "clipboard"))
  check("before the first read it says it's reading", Engine.run("v ", cfg, { clipboard: null })[0].title === "Reading your clipboard history…")
  check("no Omarchy history says why", Engine.run("v ", cfg, { clipboard: { loaded: true, available: false, problem: "", entries: [] } })[0].title === "No clipboard history to show")
  check("a few clear matches mix into normal search, under apps", (r => r.filter(x => x.provider === "clipboard").length === 1 && r.find(x => x.provider === "clipboard").score < 60)(run("december")))
  check("at most three, never images, nothing for short words", run("ssh").filter(x => x.provider === "clipboard").length <= 3 && run("image").every(x => x.provider !== "clipboard") && run("de").every(x => x.provider !== "clipboard"))
  check("no clip rows inside other modes", run("kill invoice").every(x => x.provider !== "clipboard") && run(":invoice").every(x => x.provider !== "clipboard") && run("g invoice").every(x => x.provider !== "clipboard"))
  check("inGlobalSearch: false keeps them to \"v \"", run("december", null, Engine.deepMerge(cfg, { clipboard: { inGlobalSearch: false } })).every(x => x.provider !== "clipboard")
    && run("v december", null, Engine.deepMerge(cfg, { clipboard: { inGlobalSearch: false } })).length === 1)
  const mine = Engine.deepMerge(cfg, { commands: cfg.commands.concat([{ keyword: "v", title: "Mine", open: "https://example.com/?q={q}" }]) })
  check("your own \"v\" keyword wins", run("v x", null, mine)[0].title === "Mine: x" && run("v x", null, mine).every(r => r.provider !== "clipboard") && Engine.mode("v x", mine).label === "Mine")
  const off = Engine.deepMerge(cfg, { providers: cfg.providers.filter(p => p !== "clipboard") })
  check("with the feature off, \"v …\" is no mode and lists no clips", Engine.mode("v x", off) === null && run("v ", null, off).every(r => r.provider !== "clipboard"))
  check("found by name", run("clip").some(r => r.title === "Clipboard history" && r.complete === "v "))
  // Timing: what the bar does on each key, with 500 entries.
  const many = { stamp: "s", available: true, pins: [], entries: [] }
  const W = "invoice deploy github window colour theme shell kernel report meeting table river stone apple market query build".split(" ")
  for (let i = 0; i < 500; i++) many.entries.push(i % 7 === 0 ? t(i, "#" + (i * 2654435761 % 16777216).toString(16).padStart(6, "0"))
    : t(i, Array.from({ length: 20 + i % 200 }, (_, j) => W[(i * 7 + j * 13) % W.length]).join(" ").slice(0, 2000), { length: 400 + i * 40 }))
  const time = fn => { const n = 50, s = process.hrtime.bigint(); for (let k = 0; k < n; k++) fn(); return Number(process.hrtime.bigint() - s) / 1e6 / n }
  const built = Clip.build(many, null), msBuild = time(() => Clip.build(many, null)), msRebuild = time(() => Clip.build(many, built))
  const c500 = { loaded: true, available: true, entries: built }
  const q500 = (q, f) => () => Engine.run(q, cfg, { rates, zones, now, emojis, apps, launches, clipboard: c500, clipFilter: f || "all" })
  const ms = { open: time(q500("v ")), filter: time(q500("v report riv")), kind: time(q500("v ", "colour")), mixed: time(q500("report")) }
  CLIP_TIMINGS = { build: msBuild, rebuild: msRebuild, ...ms }
  check("500 entries: building " + msBuild.toFixed(2) + " ms, rereading " + msRebuild.toFixed(2) + " ms, \"v \" " + ms.open.toFixed(2) + " ms, \"v report riv\" " + ms.filter.toFixed(2)
    + " ms, a kind " + ms.kind.toFixed(2) + " ms, mixed search " + ms.mixed.toFixed(2) + " ms (target 50 ms)", Object.values(ms).every(v => v < 50) && msBuild < 50) }

// bin/commandbar-clipboard, run against a throwaway HOME with stand-ins for wl-copy, hyprctl and xdg-open.
{ const fs = require("fs"), os = require("os"), crypto = require("crypto"), zlib = require("zlib"), { spawnSync } = require("child_process")
  const home = fs.mkdtempSync(os.tmpdir() + "/commandbar-clip-"), stubs = home + "/stubs", state = home + "/.local/state/omarchy", imgs = state + "/clipboard-images"
  fs.mkdirSync(imgs, { recursive: true }); fs.mkdirSync(stubs)
  const history = state + "/clipboard-history.json"
  // Each stand-in records its arguments and what it got on stdin.
  for (const name of ["wl-copy", "hyprctl", "xdg-open"])
    fs.writeFileSync(stubs + "/" + name, "#!/bin/bash\nprintf '%s\\n' \"$@\" > \"$STUBS/" + name + ".args\"\ncat > \"$STUBS/" + name + ".in\"\n" + (name === "hyprctl" ? "echo ok\n" : ""), { mode: 0o755 })
  const env = Object.assign({}, process.env, { HOME: home, XDG_STATE_HOME: "", PATH: stubs + ":" + process.env.PATH, STUBS: stubs })
  const helper = (args, input) => spawnSync("python3", ["-I", P + "bin/commandbar-clipboard"].concat(args), { input: input === undefined ? "" : input, env, maxBuffer: 64 << 20 })
  const list = stamp => { const r = helper(["list"].concat(stamp ? [stamp] : [])); return r.status === 0 ? JSON.parse(r.stdout) : { failed: r.status, err: r.stderr.toString() } }
  const act = (action, req) => { for (const f of fs.readdirSync(stubs)) if (/\.(args|in)$/.test(f)) fs.rmSync(stubs + "/" + f); return helper([action], JSON.stringify(req)) }
  const got = name => fs.existsSync(stubs + "/" + name) ? fs.readFileSync(stubs + "/" + name, "utf8") : null
  const check = (name, ok, extra) => { console.log((ok ? "ok  " : "FAIL") + "  clipboard helper: " + name + (extra ? " → " + extra : "")); if (!ok) fails++ }
  const png = (w, h) => {
    const chunk = (type, body) => { const b = Buffer.concat([Buffer.from(type), body]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(body.length); crc.writeUInt32BE(zlib.crc32(b) >>> 0); return Buffer.concat([len, b, crc]) }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8)
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h))), chunk("IEND", Buffer.alloc(0))])
  }
  const image = (bytes, ext) => { const p = imgs + "/" + crypto.createHash("sha256").update(bytes).digest("hex") + "." + (ext || "png"); fs.writeFileSync(p, bytes); return p }
  const good = image(png(64, 32)), huge = image(png(20000, 20000)), svg = image(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'))
  fs.writeFileSync(home + "/outside.png", png(8, 8))
  const evil = "it's $(touch " + home + "/pwned); `touch " + home + "/pwned2` && rm -rf ~ \u202eexe.gnp"
  const entries = [{ type: "text", text: evil }, { type: "text", text: "https://example.com/a?b=1" }, { type: "text", text: "mailto:a@b.co?attach=/etc/passwd" },
    { type: "text", text: "file://" + home + "/Docs/a%20b.pdf\nfile:///etc/../etc/passwd" }, { type: "text", text: '{"n":12345678901234567890,"f":1.10,"s":"a,b:{c}"}' },
    { type: "image", mime: "image/png", path: good }, { type: "image", mime: "image/png", path: huge }, { type: "image", mime: "image/png", path: svg },
    { type: "image", mime: "image/png", path: home + "/outside.png" }, { type: "image", mime: "image/png", path: imgs + "/../../outside.png" },
    { type: "text", text: "[".repeat(150) + "]".repeat(150) }, { type: "text", text: "x".repeat(100000) }, 42, null, { type: "text", text: "   " }]
  fs.writeFileSync(history, JSON.stringify(entries), { mode: 0o600 }); fs.mkdirSync(home + "/Docs")
  const l = list(), byI = i => l.entries.find(e => e.i === i)
  check("lists every usable entry, nothing else", l.available && l.entries.map(e => e.i).join() === "0,1,2,3,4,5,6,7,8,9,10,11", l.entries.map(e => e.i).join())
  check("counts hidden characters and takes them out", byI(0).hidden === 1 && byI(0).text.indexOf("\u202e") === -1)
  check("file lines are read as files", byI(3).type === "file" && byI(3).paths[0] === home + "/Docs/a b.pdf")
  check("the list holds only the start of a long entry", byI(11).text.length === 2000 && byI(11).length === 100000)
  check("an image in Omarchy's folder is shown, with its size", byI(5).path === good && byI(5).width === 64 && byI(5).height === 32)
  check("an image over the pixel cap isn't decoded", byI(6).path === "" && byI(6).width === 20000)
  check("an SVG named .png isn't handed to Qt", byI(7).path === "")
  check("an image outside Omarchy's folder is refused, even through ..", byI(8).path === "" && byI(9).path === "")
  check("an unchanged history isn't read again", list(l.stamp).unchanged === true)
  // What the bar runs: requests, which hold an entry's key, only ever go to stdin.
  { const qml = fs.readFileSync(P + "services/Clipboard.qml", "utf8"), runs = qml.match(/(?:command(?: =|:)|execDetached\()\s*\[.*\]/g).map(x => x.slice(x.indexOf("[")))
    check("no entry's key or text in the arguments the bar runs", JSON.stringify(runs) === JSON.stringify(['["python3", "-I", clipboard.helper, "list", clipboard.stamp]',
      '["python3", "-I", clipboard.helper, "preview"]', '["python3", "-I", clipboard.helper, job.action]', '["notify-send", "-a", "Command Bar", "Clipboard", reason]']), runs.length + " commands") }

  let r = act("paste", { key: byI(0).key, i: 0 })
  check("paste: the whole text reaches wl-copy on stdin, then Hyprland pastes", r.status === 0 && got("wl-copy.in") === evil && got("wl-copy.args") === "--type\ntext/plain;charset=utf-8\n" && got("hyprctl.args") === "dispatch\no.universal_paste\n", r.stderr.toString())
  check("nothing in the text ran", !fs.existsSync(home + "/pwned") && !fs.existsSync(home + "/pwned2"))
  r = act("copy", { key: byI(11).key, i: 11 })
  check("copy gives the whole entry, not the list's start", r.status === 0 && got("wl-copy.in").length === 100000 && got("hyprctl.args") === null)
  r = act("copy", { key: byI(5).key, i: 5 })
  check("an image is copied as an image", r.status === 0 && got("wl-copy.args") === "--type\nimage/png\n" && fs.readFileSync(stubs + "/wl-copy.in").equals(fs.readFileSync(good)))
  r = act("open", { key: byI(1).key, i: 1 })
  check("a link opens", r.status === 0 && got("xdg-open.args") === "https://example.com/a?b=1\n")
  r = act("open", { key: byI(2).key, i: 2 })
  check("a mailto: with a query doesn't (CVE-2020-27748)", r.status === 3 && got("xdg-open.args") === null, r.stderr.toString().trim())
  r = act("open", { key: byI(3).key, i: 3 })
  check("a file isn't opened, only its folder", r.status === 0 && got("xdg-open.args") === home + "/Docs\n")
  r = act("open", { key: byI(7).key, i: 7 })
  check("an image that isn't one isn't opened", r.status === 3 && got("xdg-open.args") === null)
  r = act("preview", { key: byI(4).key, i: 4 })
  const pv = JSON.parse(r.stdout)
  check("JSON is tidied without changing a value", pv.json && pv.text === '{\n  "n": 12345678901234567890,\n  "f": 1.10,\n  "s": "a,b:{c}"\n}', JSON.stringify(pv.text))
  r = act("tidy", { key: byI(10).key, i: 10 })
  check("deep JSON isn't tidied into megabytes", r.status === 3 && got("wl-copy.in") === null, r.stderr.toString().trim())
  r = act("preview", { key: byI(11).key, i: 11 })
  check("a preview is capped", JSON.parse(r.stdout).text.length === 8000 && JSON.parse(r.stdout).cut === true)
  check("an entry that moved is still found by its key", act("copy", { key: byI(1).key, i: 0 }).status === 0 && got("wl-copy.in") === "https://example.com/a?b=1")
  check("one that's gone isn't swapped for another", act("paste", { key: "0123456789abcdef0123", i: 1 }).status === 3 && got("wl-copy.in") === null)
  check("bad requests are refused", ["", "{", "[]", '{"key":"x"}', '{"key":"../../etc"}'].every(x => helper(["paste"], x).status === 3) && helper(["paste", "0", "k"]).status === 2)
  check("only a short colour can be copied as given text", act("copy", { text: "rgb(1, 2, 3)" }).status === 0 && got("wl-copy.in") === "rgb(1, 2, 3)"
    && act("copy", { text: "x".repeat(100) }).status === 3 && act("copy", { text: "a\u001bb" }).status === 3)

  { fs.writeFileSync(history, JSON.stringify([{ type: "text", text: "rm -rf ~\nfile:///home/u/a.pdf" }, { type: "text", text: "file:///home/u/a.pdf\nrm -rf ~" },
      { type: "text", text: Array.from({ length: 25 }, (_, i) => "file:///home/u/" + i).join("\n") }]))
    const m = list().entries, Clip = load(P + "lib/Clip.js")
    check("a file line can't hide other text that would be pasted with it", m[0].type === "text" && m[1].type === "text" && m[1].text.includes("rm -rf ~"))
    check("every copied file is counted, though only 20 are listed", m[2].paths.length === 20 && Clip.prepare(m[2]).title === "25 files")
    fs.writeFileSync(history, JSON.stringify(entries)) }

  // pins
  check("pin", act("pin", { key: byI(0).key, i: 0 }).status === 0 && act("pin", { key: byI(1).key, i: 1 }).status === 0)
  const pins = home + "/.cache/omarchy-commandbar/clipboard-pins.json"
  const l2 = list()
  check("pins are listed, newest first, in a private file", l2.pins.map(p => p.text).join("|") === "https://example.com/a?b=1|" + evil.replace("\u202e", "") && (fs.statSync(pins).mode & 0o777) === 0o600)
  check("a pin outlives the history", (fs.writeFileSync(history, "[]"), list().pins.length === 2))
  check("a pin pastes in full", act("paste", { key: l2.pins[1].key, pin: true }).status === 0 && got("wl-copy.in") === evil)
  check("images can't be pinned", (fs.writeFileSync(history, JSON.stringify(entries)), act("pin", { key: byI(5).key, i: 5 }).status === 3))
  check("unpin", act("unpin", { key: l2.pins[0].key, pin: true }).status === 0 && list().pins.length === 1)
  check("at most 50 pins", (() => { fs.writeFileSync(history, JSON.stringify(Array.from({ length: 60 }, (_, i) => "pin " + i))); const e = list().entries
    for (let i = 0; i < 49; i++) act("pin", { key: e[i].key, i }); return list().pins.length === 50 && act("pin", { key: e[55].key, i: 55 }).status === 3 })())
  fs.rmSync(pins); fs.symlinkSync(home + "/outside.png", pins)
  check("a symlinked pins file is refused, and nothing is written through it", act("pin", { key: list().entries[0].key, i: 0 }).status === 3 && fs.readFileSync(home + "/outside.png")[0] === 137)
  fs.rmSync(pins)

  // the history file itself
  fs.writeFileSync(history, JSON.stringify(entries))
  fs.renameSync(history, home + "/h.json"); fs.symlinkSync(home + "/h.json", history)
  check("a symlinked history is refused", (r => r.available === false && /can't be opened/.test(r.problem))(list()))
  fs.rmSync(history); fs.writeFileSync(history, "{oops"); check("a broken history says so", (r => r.available === false && r.problem !== "")(list()))
  fs.writeFileSync(history, '{"a":1}'); check("so does one that isn't a list", list().available === false)
  fs.rmSync(history); fs.writeFileSync(history, ""); fs.truncateSync(history, 48 * 1024 * 1024 + 1)
  check("an oversized history isn't read", (r => r.available === false && /over 48 MB/.test(r.problem))(list()))
  fs.rmSync(history)
  check("no history at all", (r => r.available === false && r.problem === "" && r.entries.length === 0)(list()))
  if (process.getuid && process.getuid() === 0) {
    fs.writeFileSync(history, "[]"); fs.chownSync(history, 65534, 65534)
    check("another user's history is refused", /isn't a regular file of yours/.test(list().problem))
    fs.rmSync(history) }
  fs.writeFileSync(history, JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ type: "text", text: ("entry " + i + " ").repeat(i % 3 ? 20 : 6000) }))))
  const t0 = process.hrtime.bigint(); for (let k = 0; k < 5; k++) list(); const msList = Number(process.hrtime.bigint() - t0) / 5e6
  const st = list().stamp, t1 = process.hrtime.bigint(); for (let k = 0; k < 5; k++) list(st); const msSame = Number(process.hrtime.bigint() - t1) / 5e6
  CLIP_TIMINGS.helperList = msList; CLIP_TIMINGS.helperUnchanged = msSame; CLIP_TIMINGS.historyMB = fs.statSync(history).size / 1048576
  check("reading 500 entries (" + CLIP_TIMINGS.historyMB.toFixed(1) + " MB) takes " + msList.toFixed(0) + " ms, an unchanged one " + msSame.toFixed(0) + " ms, in the background", msList < 1000)
  check("nothing written to the plugin folder", !fs.existsSync(P + "bin/__pycache__"))
  fs.rmSync(home, { recursive: true, force: true }) }
if (process.env.CLIP_TIMINGS) require("fs").writeFileSync(process.env.CLIP_TIMINGS, JSON.stringify(CLIP_TIMINGS, null, 1))

fails += require("./t3")()

console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0)
