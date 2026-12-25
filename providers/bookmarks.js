.pragma library
.import "files.js" as Files

// Fuzzy-search the default browser's bookmarks and open one. CommandBar.qml
// keeps them in ctx.bookmarks: [{ title, url, folder, profile }] and the
// browser's name in ctx.browserName.
//
//   b gh issues → bookmarks only, fuzzy, up to 20
//   notion wiki → good matches also show among the other results, unless
//                 "bookmarks": { "inGlobalSearch": false } in the config
//
// Matching is fzf-like: the query's characters appear in order in the title
// (or the address), with bonuses for runs and word starts. Each space-separated
// word must match on its own, in any order.

var LIMIT = 20          // in "b " mode
var MIXED_LIMIT = 4     // among everything else
var MODE = /^\s*b\s(.*)$/i

// Whether "b …" is the bookmarks-only mode: the feature is on and none of your
// own keyword commands is called "b" (yours wins). Apps and windows stand
// aside for it.
function isMode(query, ctx) {
  return !!(ctx && ctx.bookmarksOn && (ctx.keywords || []).indexOf("b") === -1 && MODE.test(query))
}

// Whether the character before `i` ends a word, so `i` starts one.
function wordStart(hay, i) {
  var c = i === 0 ? 0 : hay.charCodeAt(i - 1)
  return !((c >= 97 && c <= 122) || (c >= 48 && c <= 57))   // a-z, 0-9
}

// Score `needle` as an in-order subsequence of `hay` (both lower case);
// 0 when it isn't one.
function fuzzy(needle, hay) {
  if (!needle) return 1
  var n = needle.length, h = hay.length
  if (n > h) return 0
  var direct = hay.indexOf(needle)
  if (direct !== -1) {
    return 100 + (wordStart(hay, direct) ? 40 : 0) + (direct === 0 ? 20 : 0) - Math.min(direct, 30) * 0.3 + n * 2
  }
  var score = 0, run = 0, j = 0, first = -1, prev = -2
  for (var i = 0; i < n; i++) {
    j = hay.indexOf(needle[i], j)
    if (j === -1) return 0
    if (first < 0) first = j
    run = j === prev + 1 ? run + 1 : 0
    score += 1 + (wordStart(hay, j) ? 6 : 0) + run * 3
    prev = j
    j++
  }
  return score - Math.min(first, 20) * 0.2 - (prev - first + 1 - n) * 0.15
}

// "https://www.github.com/foo" → "github.com/foo"
function shortUrl(url) {
  return String(url).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "")
}

// The lower-case text every bookmark is matched on, worked out once per list
// rather than on every key. services/Bookmarks.qml never edits its list, it
// puts a new one in its place, so a different list is what starts this over.
var known = { list: null, texts: [] }
function textsOf(list) {
  if (known.list !== list) {
    known = { list: list, texts: list.map(function(b) {
      return { title: String(b.title || "").toLowerCase(), url: shortUrl(b.url).toLowerCase(), folder: String(b.folder || "").toLowerCase() }
    }) }
  }
  return known.texts
}

// Best score for one bookmark's texts, 0 when a query word matches nowhere.
function rank(text, words) {
  var total = 0
  for (var i = 0; i < words.length; i++) {
    var w = words[i]
    var best = Math.max(fuzzy(w, text.title), fuzzy(w, text.url) * 0.8, fuzzy(w, text.folder) * 0.5)
    if (best <= 0) return 0
    total += best
  }
  return total / words.length
}

function search(q, list, limit) {
  var words = q.toLowerCase().split(/\s+/).filter(function(w) { return w })
  var texts = words.length ? textsOf(list) : []
  var hits = []
  for (var i = 0; i < list.length; i++) {
    var r = words.length ? rank(texts[i], words) : 1
    if (r > 0) hits.push({ b: list[i], r: r, i: i })
  }
  hits.sort(function(x, y) { return y.r - x.r || x.i - y.i })
  return hits.slice(0, limit)
}

function row(hit, score, browser) {
  var b = hit.b
  var where = [shortUrl(b.url)]
  if (b.folder) where.push(b.folder)
  return {
    title: b.title || shortUrl(b.url),
    subtitle: where.join(" · "),
    icon: "󰃀",
    score: score,
    copy: b.url,
    group: browser ? browser + " bookmarks" : "Bookmarks",
    run: { kind: "open", target: b.url, label: "open" }
  }
}

var provider = {
  id: "bookmarks",
  name: "Bookmarks",
  icon: "󰃀",
  help: [
    { id: "bookmarks", title: "Open a bookmark", keywords: "browser favorites website", about: "Type b and part of a bookmark's name or address. Letters can be spread out: gh iss finds GitHub Issues",
      examples: [{ q: "b ", title: "All your bookmarks", note: "From your default browser" }] }
  ],
  match: function(query, ctx) {
    if (ctx.filesOn && Files.isPath(query)) return []
    var list = ctx.bookmarks || []
    var browser = ctx.browserName || ""
    if (MODE.test(query) && !isMode(query, ctx)) return []   // your own "b" command
    var mode = query.match(MODE)
    if (mode) {
      var q = mode[1].trim()
      var hits = search(q, list, LIMIT)
      return hits.map(function(h, n) { return row(h, 97 - n * 0.01, browser) })
    }
    // Mixed in with apps and the rest: only clear matches, under apps (70+).
    if (ctx.settings && ctx.settings.inGlobalSearch === false) return []
    var text = query.trim()
    if (text.length < 3 || list.length === 0) return []
    var mixed = search(text, list, MIXED_LIMIT).filter(function(h) { return h.r >= 100 })
    return mixed.map(function(h, n) { return row(h, 60 + Math.min(h.r, 200) * 0.03 - n * 0.01, browser) })
  }
}
