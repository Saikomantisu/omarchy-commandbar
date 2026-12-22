.pragma library

// Clipboard entries: what kind each one is, how it is shown, and the checks
// every action relies on. Pure, so tests run it in node.
//
// Every clip is untrusted: a web page or any app can put text on the
// clipboard. So text is only ever shown as plain text with control and
// direction characters taken out, never put in a shell command, and only
// handed to other programs through bin/commandbar-clipboard, which reads it
// on stdin.

// How much of an entry is kept in memory for the list and search. The helper
// already cuts previews to this; pins are cut here too.
var PREVIEW_CHARS = 2000
// A pin keeps the whole text, so it can still be pasted after Omarchy has
// dropped the entry. Longer clips aren't pinned.
var PIN_CHARS = 8192
var PIN_LIMIT = 50

var KINDS = ["text", "link", "colour", "code", "file", "image"]
var FILTERS = [
  { id: "all", label: "All" },
  { id: "text", label: "Text" },
  { id: "link", label: "Links" },
  { id: "colour", label: "Colours" },
  { id: "code", label: "Code" },
  { id: "file", label: "Files" },
  { id: "image", label: "Images" }
]
var ICONS = { text: "󰦨", link: "󰌹", colour: "󰏘", code: "󰅩", file: "󰈔", image: "󰋩" }
var NAMES = { text: "Text", link: "Link", colour: "Colour", code: "Code", file: "Files", image: "Image" }

// C0 controls but tab and newline, DEL, C1 controls, and the characters that
// reorder or hide text (bidi overrides and isolates, the line and paragraph
// separators, the byte order mark). Without them a clip can't move the
// cursor, change colours in a terminal it is pasted into from the preview,
// or show different text from what it holds.
var UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029\ufeff]/g

function clean(text) {
  return String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n").replace(UNSAFE, "")
}

// One line for a list row.
function oneLine(text, max) {
  var s = clean(text).replace(/\s+/g, " ").trim()
  var n = max || 200
  return s.length > n ? s.slice(0, n - 1) + "…" : s
}

// ---------------------------------------------------------------- colours

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }
function hex2(n) { var s = Math.round(clamp(n, 0, 255)).toString(16); return s.length === 1 ? "0" + s : s }

// "#e6a347", "#fff", "#e6a347cc", "rgb(230, 163, 71)", "rgba(…)", "hsl(35 77% 59%)"
// → { r, g, b, a } (0–255, alpha 0–1), or null.
function parseColour(text) {
  var s = String(text || "").trim().toLowerCase()
  if (s.length > 64) return null
  var m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/)
  if (m) {
    var h = m[1]
    if (h.length <= 4) h = h.split("").map(function(c) { return c + c }).join("")
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16),
             a: h.length === 8 ? Math.round(parseInt(h.slice(6, 8), 16) / 255 * 100) / 100 : 1 }
  }
  var num = "\\s*(-?\\d+(?:\\.\\d+)?)(%?)\\s*"
  var sep = "[\\s,]"
  m = s.match(new RegExp("^rgba?\\(" + num + sep + num + sep + num + "(?:[,/]" + num + ")?\\)$"))
  if (m) {
    var ch = function(v, pct) { return clamp(pct ? Number(v) * 2.55 : Number(v), 0, 255) }
    return { r: ch(m[1], m[2]), g: ch(m[3], m[4]), b: ch(m[5], m[6]), a: alpha(m[7], m[8]) }
  }
  m = s.match(new RegExp("^hsla?\\(\\s*(-?\\d+(?:\\.\\d+)?)(?:deg)?\\s*" + sep + num + sep + num + "(?:[,/]" + num + ")?\\)$"))
  if (m) {
    var rgb = hslToRgb(Number(m[1]), clamp(Number(m[2]), 0, 100), clamp(Number(m[4]), 0, 100))
    rgb.a = alpha(m[6], m[7])
    return rgb
  }
  return null
}

function alpha(v, pct) {
  if (v === undefined || v === "") return 1
  return Math.round(clamp(pct ? Number(v) / 100 : Number(v), 0, 1) * 100) / 100
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100
  var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2
  var p = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return { r: (p[0] + m) * 255, g: (p[1] + m) * 255, b: (p[2] + m) * 255 }
}

function rgbToHsl(c) {
  var r = c.r / 255, g = c.g / 255, b = c.b / 255
  var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  var h = 0, s = 0
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1))
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = Math.round(h * 60); if (h < 0) h += 360
  }
  return { h: h, s: Math.round(s * 100), l: Math.round(l * 100) }
}

// The three ways to copy a colour: "#e6a347", "rgb(230, 163, 71)", "hsl(35, 77%, 59%)".
function colourFormats(c) {
  var a = c.a !== undefined && c.a < 1
  var hex = "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (a ? hex2(c.a * 255) : "")
  var r = Math.round(c.r), g = Math.round(c.g), b = Math.round(c.b), hsl = rgbToHsl(c)
  return {
    hex: hex,
    rgb: a ? "rgba(" + r + ", " + g + ", " + b + ", " + c.a + ")" : "rgb(" + r + ", " + g + ", " + b + ")",
    hsl: a ? "hsla(" + hsl.h + ", " + hsl.s + "%, " + hsl.l + "%, " + c.a + ")" : "hsl(" + hsl.h + ", " + hsl.s + "%, " + hsl.l + "%)"
  }
}

// ---------------------------------------------------------------- links

// Only web addresses and plain mailto: are opened. A mailto: with a query is
// refused: some mail apps attach files named in it (xdg-utils CVE-2020-27748),
// and nothing a clip says should pick files to send. The helper checks again.
function safeLink(text) {
  var s = String(text || "").trim()
  if (s.length > 2048 || /[\s\u0000-\u001f\u007f-\u009f<>"'`\\]/.test(s)) return ""
  // A plain host name and port: no user name or password before an @, which
  // can make an address look like it goes somewhere else.
  if (/^https?:\/\/[a-z0-9](?:[a-z0-9.\-]*[a-z0-9])?(?::\d{1,5})?(?:[\/?#]|$)/i.test(s)) return s
  if (/^mailto:[^?#\/]+@[^?#\/]+$/i.test(s)) return s
  return ""
}

function linkHost(url) {
  var m = String(url).match(/^[a-z]+:\/\/([^\/?#]+)/i) || String(url).match(/^mailto:(.*)$/i)
  return m ? m[1] : ""
}

// ---------------------------------------------------------------- code

// JSON that parses, or text that reads like code: several lines with the
// punctuation of one, or one line that is a shell or language one-liner.
function looksLikeCode(text, complete) {
  var s = String(text || "").trim()
  if (!s) return false
  if (/^[\[{]/.test(s) && /[\]}]$/.test(s)) {
    if (!complete) return true
    try { JSON.parse(s); return true } catch (e) {}
  }
  var lines = s.split("\n")
  if (lines.length >= 2) {
    var codey = 0
    for (var i = 0; i < lines.length && i < 40; i++)
      if (/[;{}]\s*$|^\s*(?:import|export|from|def|class|function|const|let|var|return|if|for|while|#include|package|fn|pub|<\/?[a-z]+[ >])\b|=>|::|^\s{2,}\S/.test(lines[i])) codey++
    return codey >= Math.min(3, lines.length)
  }
  return /^(?:sudo |git |npm |pnpm |bun |yarn |cd |ls |cat |curl |ssh |docker |kubectl |pacman |yay |omarchy |\$ )/.test(s)
      || /^(?:const|let|var|import|def|fn|SELECT|select)\s/.test(s)
}

function isJson(text) {
  var s = String(text || "").trim()
  if (!/^[\[{]/.test(s)) return false
  try { var v = JSON.parse(s); return v !== null && typeof v === "object" } catch (e) { return false }
}

// Reindents JSON character by character, so numbers and strings come out
// exactly as they went in (parsing would round big numbers). Only called on
// text that already parsed. bin/commandbar-clipboard does the same for the
// whole text when you copy it tidied.
function tidyJson(text) {
  var s = String(text || ""), out = [], depth = 0, inString = false, pad = "  "
  function nl() { out.push("\n"); for (var k = 0; k < depth; k++) out.push(pad) }
  for (var i = 0; i < s.length; i++) {
    var c = s[i]
    if (inString) {
      out.push(c)
      if (c === "\\") { out.push(s[++i] || "") }
      else if (c === "\"") inString = false
      continue
    }
    if (c === "\"") { inString = true; out.push(c) }
    else if (c === "{" || c === "[") {
      var j = i + 1
      while (j < s.length && /\s/.test(s[j])) j++
      if (s[j] === (c === "{" ? "}" : "]")) { out.push(c, s[j]); i = j; continue }
      out.push(c); depth++; nl()
    }
    else if (c === "}" || c === "]") { depth = Math.max(0, depth - 1); nl(); out.push(c) }
    else if (c === ",") { out.push(c); nl() }
    else if (c === ":") out.push(": ")
    else if (!/\s/.test(c)) out.push(c)
  }
  return out.join("")
}

// ---------------------------------------------------------------- entries

// The helper's entry ({ i, key, type, text, length, lines, paths, path, mime })
// with its kind, its search text and how it is shown.
function prepare(e) {
  var type = e.type === "image" ? "image" : (e.type === "file" ? "file" : "text")
  var text = clean(e.text).slice(0, PREVIEW_CHARS)
  var complete = typeof e.length === "number" ? e.length <= PREVIEW_CHARS : true
  var kind = type
  var colour = null, link = ""
  if (type === "text") {
    var t = text.trim()
    if (complete && t.indexOf("\n") === -1 && (colour = parseColour(t))) kind = "colour"
    else if (complete && t.indexOf("\n") === -1 && (link = safeLink(t))) kind = "link"
    else if (looksLikeCode(text, complete)) kind = "code"
  }
  var paths = Array.isArray(e.paths) ? e.paths.map(function(p) { return clean(p) }).slice(0, 20) : []
  var title = kind === "image" ? (e.mime === "image/png" ? "Screenshot or image" : "Image")
            : kind === "file" ? (paths.length === 1 ? baseName(paths[0]) : paths.length + " files")
            : oneLine(text)
  var length = typeof e.length === "number" ? e.length : text.length
  return {
    i: e.i, key: String(e.key || ""), type: type, kind: kind, text: text, length: length,
    lines: typeof e.lines === "number" ? e.lines : text.split("\n").length,
    complete: complete, paths: paths, path: kind === "image" ? String(e.path || "") : "",
    mime: String(e.mime || ""), colour: colour, link: link, pinned: false,
    title: title || "(blank)",
    search: (kind === "file" ? paths.join(" ") : kind === "image" ? "image screenshot picture " + String(e.mime || "") : text).toLowerCase()
  }
}

// A pin, saved as { key, text, kind, at }, made into an entry like the others.
// Its text is the whole clip, kept by us.
function fromPin(p) {
  var e = prepare({ i: -1, key: p.key, type: p.kind === "file" ? "file" : "text", text: String(p.text || "").slice(0, PREVIEW_CHARS),
                    length: String(p.text || "").length, paths: p.kind === "file" ? filePaths(p.text) : [] })
  e.pinned = true
  e.pinText = String(p.text || "")
  return e
}

function baseName(path) {
  var s = String(path || "").replace(/\/+$/, "")
  return s.slice(s.lastIndexOf("/") + 1) || s
}

// file:// lines, as Omarchy reads them, decoded.
function filePaths(text) {
  var out = []
  var lines = String(text || "").split(/\r?\n/)
  for (var i = 0; i < lines.length; i++) {
    var v = lines[i].trim()
    if (v.indexOf("file://") !== 0) continue
    var p = v.slice(7)
    if (p.indexOf("localhost/") === 0) p = p.slice(9)
    if (p.charAt(0) !== "/") continue
    try { p = decodeURIComponent(p) } catch (e) {}
    out.push(p)
  }
  return out
}

// Subtitle: "Link · github.com", "Text · 3 lines", "Colour · rgb(230, 163, 71)".
function describe(e) {
  var bits = [e.pinned ? "Pinned" : NAMES[e.kind]]
  if (e.kind === "link") bits.push(linkHost(e.link))
  else if (e.kind === "colour") bits.push(colourFormats(e.colour).rgb)
  else if (e.kind === "file") bits.push(e.paths.length === 1 ? e.paths[0] : e.paths.slice(0, 2).map(baseName).join(", "))
  else if (e.kind === "image") bits.push(e.mime.replace(/^image\//, "").toUpperCase())
  else bits.push(e.lines > 1 ? e.lines + " lines" : e.length + (e.length === 1 ? " character" : " characters"))
  if (e.pinned && e.kind !== "text") bits.splice(1, 0, NAMES[e.kind])
  return bits.filter(function(b) { return b }).join(" · ")
}

// The second action (Alt+Enter) for an entry, or null.
function secondary(e) {
  if (!e) return null
  if (e.kind === "link") return { id: "open", label: "Open" }
  if (e.kind === "image") return { id: "open", label: "Open" }
  if (e.kind === "file") return { id: "open", label: "Show in folder" }
  if (e.kind === "colour") return { id: "colour", label: e.text.trim().charAt(0) === "#" ? "Copy as RGB" : "Copy as hex" }
  if (e.kind === "code" && (e.complete ? isJson(e.text) : /^\s*[\[{]/.test(e.text))) return { id: "tidy", label: "Copy tidied JSON" }
  return null
}

// The text Alt+Enter copies for a colour: rgb() for a hex value, hex otherwise.
function otherColourFormat(e) {
  var f = colourFormats(e.colour)
  return e.text.trim().charAt(0) === "#" ? f.rgb : f.hex
}

// Every word must appear somewhere in the entry, in any order.
function matches(e, words) {
  for (var i = 0; i < words.length; i++) if (e.search.indexOf(words[i]) === -1) return false
  return true
}

function words(q) {
  return String(q || "").toLowerCase().split(/\s+/).filter(function(w) { return w })
}

// Pins first, newest pin first; then history, newest first. History entries
// that are pinned are shown once, as the pin.
function merge(entries, pins) {
  var pinned = {}
  var out = []
  for (var p = 0; p < pins.length; p++) { pinned[pins[p].key] = true; out.push(pins[p]) }
  for (var i = 0; i < entries.length; i++) if (!pinned[entries[i].key]) out.push(entries[i])
  return out
}
