.pragma library
.import "../lib/Clip.js" as Clip
.import "../lib/T3Logos.js" as Logos

// T3 Code threads, for people who have its `t3` command. services/T3.qml
// keeps ctx.t3: { installed, threads, limits }, loaded by bin/commandbar-t3.
//
//   t3                   → threads, the ones waiting on you first, settled ones left out
//   t3 redesign          → any thread by title, settled ones too
//   t3 new fix the nav   → that prompt as a draft in the app; you send it
//   t3 pr · t3 pr nav    → open pull requests
//   t3 usage             → what's left of your subscription limits
//
// The projects to list come from "t3": { "projects": [] } in the config.
// Titles are written by agents, so they are cleaned before they're shown.

var LIMIT = 30
var MAX_PROMPT = 8000      // T3 refuses longer prompt links
var MODE = /^\s*t3(?:\s+(.*))?$/i
var ICON = "T3"                    // plain letters, drawn in the theme's font and colours
var CLOSED = "T3 Code isn't running"      // as bin/commandbar-t3 says it
var RUNNING = /^(queued|preparing|starting|running|waiting)$/

// In the order they're listed. The labels and tones are T3's own sidebar's, and
// `words` find every thread in that state ("t3 failed"). ui/T3Status.qml has the colours.
var GROUPS = [
  { name: "Needs you", icon: "󰋗", status: { label: "Needs you", tone: "input" }, words: ["needs", "you", "waiting"], none: "No threads need you right now" },
  { name: "Working", icon: "󰐌", status: { label: "Working", tone: "working" }, words: ["working", "running"], none: "No threads are working right now" },
  { name: "Failed", icon: "󰀨", status: { label: "Failed", tone: "failed" }, words: ["failed"], none: "No failed threads" },
  { name: "Recent", icon: "󰗠", status: { label: "Completed", tone: "completed" }, words: ["completed", "done"], none: "No completed threads" },
  { name: "Settled", icon: "󰄲", status: null, words: ["settled"], none: "No settled threads" }
]

var SETTLED = 4      // in GROUPS

var SUBCOMMANDS = [
  { word: "new", title: "New thread…", text: "Type your prompt after \"t3 new \"", icon: "󰐕" },
  { word: "pr", title: "Open pull requests", text: "From your threads", icon: "󰓂" },
  { word: "usage", title: "Usage limits", text: "What's left, and when it resets", icon: "󰓅" }
]

// "t3", alone or with more after it, is this mode when T3 Code is there and none of your own keyword
// commands is called "t3" (yours wins).
function isMode(query, keywords, t3) {
  return !!(t3 && t3.installed) && (keywords || []).indexOf("t3") === -1 && MODE.test(query)
}

function clean(text) { return Clip.oneLine(Clip.clean(text)) }

function millis(text) {
  var n = Date.parse(text)
  return isNaN(n) ? 0 : n
}

function span(ms) {
  var m = Math.floor(Math.max(0, ms) / 60000)
  if (m < 60) return m + "m"
  if (m < 1440) return Math.floor(m / 60) + "h" + (m % 60 && m < 600 ? " " + (m % 60) + "m" : "")
  var d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d + "d" + (h && d < 10 ? " " + h + "h" : "")
}

function ago(text, now) {
  var at = millis(text)
  if (!at) return ""
  return now - at < 60000 ? "just now" : span(now - at) + " ago"
}

// "https://app.t3.codes/threads/<env>/<id>" → the desktop app's own link, or
// "" when it isn't one.
function appLink(link) {
  var m = String(link || "").match(/\/threads\/([0-9A-Za-z-]+)\/([0-9A-Za-z_-]+)$/)
  return m ? "t3code://threads/" + m[1] + "/" + m[2] : ""
}

function groupOf(t) {
  if (t.waiting) return 0
  if (RUNNING.test(t.status)) return 1
  if (t.settled || t.snoozed) return 4
  return t.status === "failed" ? 2 : 3
}

// Every thread once, most pressing group first, newest first within it.
// Worked out once per answer from T3, not on every key: services/T3.qml puts a
// new list in place of the old one, so a different list starts this over.
var known = { projects: null, items: [] }
function listed(projects) {
  if (known.projects !== projects) known = { projects: projects, items: sorted(projects) }
  return known.items
}

function sorted(projects) {
  var out = [], seen = {}
  for (var i = 0; i < projects.length; i++) {
    var list = projects[i].threads || []
    for (var j = 0; j < list.length; j++) {
      var link = appLink(list[j].link), g = GROUPS[groupOf(list[j])]
      if (!link || seen[link]) continue      // two paths can be one project
      seen[link] = true
      out.push({ t: list[j], link: link, project: clean(projects[i].name), title: clean(list[j].title) || "Untitled", group: groupOf(list[j]),
                 states: g.words, at: millis(list[j].updatedAt) })
    }
  }
  return out.sort(function(a, b) { return a.group - b.group || b.at - a.at })
}

// Whether `word` is one of a state's words, or the start of one ("work").
function isState(words, word) {
  return words.some(function(s) { return s === word || (word.length >= 3 && s.indexOf(word) === 0) })
}

// What to say when a search finds nothing. Asking for a state nothing is in
// isn't a failed search, so it's answered.
function missText(rest, words) {
  for (var i = 0; i < GROUPS.length; i++)
    if (words.every(function(w) { return isState(GROUPS[i].words, w) })) return GROUPS[i].none
  return "No thread matches \"" + rest + "\""
}

// Whether `word` is in `hay`, at the start of a word if `starts`.
function within(hay, word, starts) {
  for (var at = hay.indexOf(word); at !== -1; at = hay.indexOf(word, at + 1))
    if (!starts || at === 0 || !/[a-z0-9]/.test(hay[at - 1])) return true
  return false
}

// The items that have every word, where words start if any do ("new" isn't in
// "renew"), else anywhere ("bar" is in "commandbar"). `textOf` is what's searched.
function search(items, words, textOf) {
  function having(starts) {
    return items.filter(function(item) {
      var hay = textOf(item).toLowerCase()
      return words.every(function(w) { return within(hay, w, starts) || isState(item.states || [], w) })
    })
  }
  var hits = having(true)
  return hits.length ? hits : having(false)
}

function joined(parts) { return parts.filter(function(p) { return !!p }).join(" · ") }

function logoOf(t) { return Logos.providerOf(t.provider, t.model) }

function threadRows(items, now, score) {
  return items.slice(0, LIMIT).map(function(item, n) {
    var g = GROUPS[item.group]
    // A run you stopped didn't complete.
    var status = item.group === 3 && item.t.status !== "completed" ? null : g.status
    return { title: item.title, subtitle: joined([ago(item.t.updatedAt, now), item.project]), icon: g.icon,
             group: item.group === SETTLED ? g.name : "Threads", status: status, logo: logoOf(item.t),
             score: score - n * 0.01, copy: "", actionLabel: "Open thread", run: { kind: "t3", target: item.link } }
  })
}

function prRows(items, words, now) {
  var found = [], seen = {}
  for (var i = 0; i < items.length; i++) {
    var prs = items[i].t.prs || []
    for (var j = 0; j < prs.length; j++) {
      var p = prs[j]
      // T3 leaves the state out until it has asked the host, and counts it open.
      if (p.state === "merged" || p.state === "closed" || !/^https:\/\/[^\s"'<>\\]+$/.test(p.url) || seen[p.url]) continue
      seen[p.url] = true
      found.push({ item: items[i], url: p.url, name: clean(p.repository) + " #" + clean(p.number) })
    }
  }
  return search(found, words, function(f) { return f.item.title + " " + f.item.project + " " + f.name }).slice(0, LIMIT).map(function(f, n) {
    return { title: f.item.title, subtitle: joined([f.name, ago(f.item.t.updatedAt, now)]), icon: "󰓂", logo: logoOf(f.item.t),
             group: "Open pull requests", score: 97 - n * 0.01, copy: "", actionLabel: "Open pull request", run: { kind: "open", target: f.url } }
  })
}

function message(title, subtitle, score) {
  return { title: title, subtitle: subtitle || "", icon: ICON, score: score || 40, copy: "", group: "T3 Code" }
}

// What T3 couldn't do. When that's because it is closed, Enter opens it.
function problemRow(title, subtitle, error, apps, score) {
  var row = message(title, subtitle, score), app = error === CLOSED ? appRow(apps) : null
  if (app) { row.run = app.run; row.actionLabel = "Open T3 Code" }
  return row
}

function newRow(prompt) {
  if (!prompt) return message("New thread…", "Type your prompt after \"t3 new \"", 98)
  if (prompt.length > MAX_PROMPT) return message("That prompt is too long", "T3 Code takes up to 8,000 characters", 98)
  return { title: "New thread: " + prompt, subtitle: "Opens a draft in T3 Code. Nothing runs until you send it", icon: "󰐕", group: "New thread",
           score: 98, copy: "", actionLabel: "Open draft", run: { kind: "t3", target: "t3code://new?prompt=" + encodeURIComponent(prompt) } }
}

// How much would be left if you spent evenly: the share of the window still to
// go, or -1 when T3 doesn't say how long it is.
function paceOf(reset, minutes, now) {
  if (!reset || typeof minutes !== "number" || !(minutes > 0)) return -1
  return Math.round(Math.max(0, Math.min(1, (reset - now) / (minutes * 60000))) * 100)
}

function usageRows(limits, now, apps) {
  if (!limits) return [message("Reading your limits…")]
  var out = [], accounts = limits.accounts || []
  for (var i = 0; i < accounts.length; i++) {
    var windows = accounts[i].windows || [], name = clean(accounts[i].name), provider = Logos.providerOf(accounts[i].provider)
    var checked = ago(accounts[i].checkedAt, now)      // said once per account
    for (var j = 0; j < windows.length; j++) {
      var w = windows[j]
      if (typeof w.remaining !== "number") continue
      var reset = millis(w.resetsAt)
      out.push({ title: Math.round(w.remaining) + "% left · " + clean(w.label), icon: "󰓅", logo: provider,
                 meter: { left: w.remaining, pace: paceOf(reset, w.minutes, now), color: Logos.barColor(provider) }, group: name || "Usage limits", score: 97 - out.length * 0.01,
                 subtitle: joined([reset > now ? "Resets in " + span(reset - now) : (reset ? "Has reset since the last check" : ""), checked ? "Checked " + checked : ""]) })
      checked = ""
    }
  }
  if (out.length) return out
  return [limits.error ? problemRow("Can't read your limits", clean(limits.error), limits.error, apps) : message("No usage limits to show", "None of your T3 Code accounts report any")]
}

// The desktop app, whatever its package calls it ("T3 Code (Nightly)"). This
// mode takes over "t3", so the app is one of its actions.
function appRow(apps, first) {
  for (var i = 0; i < (apps || []).length; i++) {
    if (!/^t3 code\b/i.test(apps[i].name)) continue
    return { title: "Open T3 Code", subtitle: "The app, where you left it", icon: ICON, group: "Actions", score: first ? 98 : 50.5,
             copy: "", actionLabel: "Open", run: { kind: "app", target: apps[i].id } }
  }
  return null
}

function projectsOf(ctx) {
  var list = ctx.settings && ctx.settings.projects
  if (typeof list === "string") list = [list]
  return (Array.isArray(list) ? list : []).filter(function(p) { return typeof p === "string" && p.trim() !== "" })
}

// The example is a whole file, so it works pasted into a new one.
function setupRow(ctx) {
  if (ctx.configError) return message("There's a mistake in commandbar.json, so none of it is used", clean(ctx.configError), 60)
  var example = "{ \"t3\": { \"projects\": [\"~/Code/my-app\"] } }"
  return { title: "Add your T3 Code projects", subtitle: "Copies an example for ~/.config/omarchy/extensions/commandbar.json", icon: ICON, group: "T3 Code",
           score: 60, copy: example, actionLabel: "Copy example" }
}

var provider = {
  id: "t3",
  name: "T3 Code",
  icon: ICON,
  commands: function(ctx) {
    if (!isMode("t3 ", ctx.keywords, ctx.t3)) return []
    return [
      { title: "Search T3 Code threads", keywords: "t3 agent sessions", text: "Search your threads, waiting ones first", complete: "t3" },
      { title: "New T3 Code thread", keywords: "t3 new agent prompt draft", text: "Opens your prompt as a draft", complete: "t3 new " },
      { title: "Show T3 Code usage limits", keywords: "t3 usage quota claude codex", text: "What's left, and when it resets", complete: "t3 usage" },
      { title: "Open T3 Code pull requests", keywords: "t3 pr prs github", text: "Open ones from your threads", complete: "t3 pr" }
    ]
  },
  help: function(ctx) {
    if (!isMode("t3 ", ctx.keywords, ctx.t3)) return []
    return [{ id: "t3", title: "T3 Code", keywords: "agent threads sessions usage", about: "Jump to a thread, start one, or check your limits",
              examples: [{ q: "t3", title: "Your threads", note: "The ones waiting on you first" },
                         { q: "t3 new ", title: "New thread", icon: "󰐕", note: "Opens as a draft. Nothing runs until you send it" },
                         { q: "t3 pr", title: "Pull requests", icon: "󰓂", note: "Open ones from your threads" },
                         { q: "t3 usage", title: "Usage limits", icon: "󰓅", note: "What's left, and when it resets" }] }]
  },
  match: function(query, ctx) {
    if (!isMode(query, ctx.keywords, ctx.t3)) return []
    var rest = (query.match(MODE)[1] || "").trim()
    var sub = rest.match(/^(new|prs?|usage|limits)(?:\s+(.*))?$/i)
    var word = sub ? sub[1].toLowerCase().replace("prs", "pr").replace("limits", "usage") : "", after = sub && sub[2] ? sub[2] : ""
    var now = ctx.now().getTime()

    if (word === "usage" && !after) {
      if (ctx.requestT3Limits) ctx.requestT3Limits()
      return usageRows(ctx.t3.limits, now, ctx.apps)
    }

    var projects = projectsOf(ctx)
    // Typing a long prompt shouldn't keep reading every project again.
    if (projects.length && ctx.requestT3Threads && (word !== "new" || !ctx.t3.threads)) ctx.requestT3Threads(projects)
    var loaded = ctx.t3.threads
    var items = listed(loaded || [])
    var words = (word === "pr" ? after : rest).toLowerCase().split(/\s+/).filter(function(w) { return !!w })
    var hits = word === "pr" ? [] : search(items, words, function(item) { return item.title + " " + item.project })

    // Threads whose title happens to match stay under the draft.
    if (word === "new") return [newRow(after)].concat(after ? threadRows(hits, now, 90) : [])

    // "t3 us" offers "t3 usage", below any thread it matches.
    var offers = word ? [] : SUBCOMMANDS.filter(function(s) { return s.word.indexOf(rest.toLowerCase()) === 0 }).map(function(s, n) {
      return { title: s.title, subtitle: s.text, icon: s.icon, group: "Actions", score: 50 - n * 0.01, copy: "", complete: "t3 " + s.word + (s.word === "new" ? " " : "") }
    })

    // "t3", "t3 op" and "t3 code" offer the app; spelled out, it comes first.
    var typed = rest.toLowerCase()
    if (!word && ("open".indexOf(typed) === 0 || "code".indexOf(typed) === 0)) {
      var app = appRow(ctx.apps, typed === "open" || typed === "code")
      if (app) offers.unshift(app)
    }

    if (!projects.length) return [setupRow(ctx)].concat(offers)
    if (!loaded) return [message("Reading your threads…", "", 60)].concat(offers)

    // Settled and snoozed threads are put away until you search for one.
    if (!rest) hits = hits.filter(function(item) { return item.group !== SETTLED })
    var rows = word === "pr" ? prRows(items, words, now) : threadRows(hits, now, 97)
    var found = rows.length
    // One row per different problem, so T3 being closed is said once.
    var problems = {}
    loaded.forEach(function(p) { if (p.error) (problems[p.error] = problems[p.error] || []).push(clean(p.name)) })
    var failed = Object.keys(problems)
    for (var i = 0; i < failed.length && !(found && words.length); i++)      // a search that found something isn't the place
      rows.push(problemRow(clean(failed[i]), problems[failed[i]].filter(function(n) { return !!n }).join(", "), failed[i], ctx.apps, 55 - i * 0.01))
    // Nothing found, in the projects that could be read.
    if (!found && loaded.some(function(p) { return !p.error }) && (!offers.length || !rest))
      rows.push(message(word === "pr" ? (after ? "No open pull request matches \"" + after + "\"" : "No open pull requests") : (rest ? missText(rest, words) : (items.length ? "No active threads" : "No threads yet")), !rest && items.length ? "Type to search your settled ones" : "", 60))
    return rows.concat(offers)
  }
}
