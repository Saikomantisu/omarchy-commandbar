.pragma library
.import "../lib/Clip.js" as Clip
.import "files.js" as Files

// Search Omarchy's clipboard history and paste from it. services/Clipboard.qml
// reads the history through bin/commandbar-clipboard and keeps it, with your
// pins, in ctx.clipboard: { loaded, available, entries }, each entry made by
// Clip.prepare (kind, title, search text…).
//
//   v           everything you copied, pins first, in a wider view with a preview
//   v gh issue  entries with all these words, in any order
//   invoice     clear matches also show among the other results, unless
//               "clipboard": { "inGlobalSearch": false } in the config
//
// Tab in clipboard mode picks a kind (links, colours, code…), passed in as
// ctx.clipFilter.

var LIMIT = 300         // rows in "v " mode; the list only draws what's on screen
var MIXED_LIMIT = 3     // among everything else
var MODE = /^\s*v\s(.*)$/i
var PLURAL = { text: "text", link: "links", colour: "colours", code: "code", file: "files", image: "images" }

// "v …" is clipboard mode when the feature is on and none of your own keyword
// commands is called "v" (yours wins). Apps and windows stand aside for it.
function isMode(query, ctx) {
  return !!(ctx && ctx.clipboardOn && (ctx.keywords || []).indexOf("v") === -1 && MODE.test(query))
}

function row(e, score, mode) {
  return {
    title: e.title,
    subtitle: Clip.describe(e),
    icon: Clip.ICONS[e.kind] || Clip.ICONS.text,
    swatch: e.kind === "colour" ? Clip.colourFormats({ r: e.colour.r, g: e.colour.g, b: e.colour.b }).hex : "",
    group: mode ? (e.pinned ? "Pinned" : "Recent") : "Clipboard",
    score: score,
    copy: "",
    actionLabel: "Paste",
    clip: e
  }
}

function note(title, subtitle) {
  return [{ title: title, subtitle: subtitle || "", icon: "󰅌", group: "Clipboard", score: 97, copy: "" }]
}

var provider = {
  id: "clipboard",
  name: "Clipboard",
  icon: "󰅌",
  commands: [
    { title: "Clipboard history", keywords: "clipboard clip clips paste pasted copy copied history pins pinned", text: "Search and paste what you copied", complete: "v " }
  ],
  help: [
    { id: "clipboard", title: "Clipboard history", about: "v and a few words. Enter pastes into your app, Tab picks links, colours, code, files or images",
      examples: [{ q: "v ", note: "Everything you copied, pins first" }, { q: "v github", note: "Only clips with all these words, in any order" }] }
  ],
  match: function(query, ctx) {
    if (ctx.filesOn && Files.isPath(query)) return []
    if (MODE.test(query) && !isMode(query, ctx)) return []   // your own "v" command
    var clip = ctx.clipboard
    var entries = (clip && clip.entries) || []
    var mode = query.match(MODE)

    if (mode) {
      if (!clip || !clip.loaded) return note("Reading your clipboard history…")
      if (!clip.available && entries.length === 0)
        return note("No clipboard history to show", "Command Bar shows Omarchy's own clipboard history, which comes with Omarchy 4")
      var w = Clip.words(mode[1])
      var filter = ctx.clipFilter || "all"
      var rows = []
      for (var i = 0; i < entries.length && rows.length < LIMIT; i++) {
        var e = entries[i]
        if (filter !== "all" && e.kind !== filter) continue
        if (w.length && !Clip.matches(e, w)) continue
        rows.push(row(e, 97 - rows.length * 0.001, true))
      }
      if (rows.length === 0) {
        var kind = PLURAL[filter] || ""
        if (w.length) return note("Nothing in your clipboard history matches \"" + mode[1].trim() + "\"" + (kind ? " among " + kind : ""),
                                  kind ? "Tab shows another kind" : "")
        return note(kind ? "No " + kind + " in your clipboard history" : "Your clipboard history is empty", kind ? "Tab shows another kind" : "")
      }
      return rows
    }

    // Mixed in with apps and the rest: a few clear matches, under apps (70+)
    // and bookmarks (60+).
    if (ctx.settings && ctx.settings.inGlobalSearch === false) return []
    var words = Clip.words(query)
    if (query.trim().length < 3 || entries.length === 0) return []
    if (!words.some(function(x) { return x.length >= 3 })) return []
    var out = []
    for (var j = 0; j < entries.length && out.length < MIXED_LIMIT; j++)
      if (entries[j].kind !== "image" && Clip.matches(entries[j], words)) out.push(row(entries[j], 55 - out.length * 0.01, false))
    return out
  }
}
