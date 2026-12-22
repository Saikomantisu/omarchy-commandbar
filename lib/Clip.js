.pragma library

// Clipboard entries: what kind each one is, how it is shown, and the checks
// every action relies on. Pure, so tests run it in node.
//
// Every clip is untrusted: a web page or any app can put text on the
// clipboard. So text is only ever shown as plain text with control and
// direction characters taken out, never put in a shell command, and only
// handed to other programs through bin/commandbar-clipboard, which reads it
// on stdin.

// How much of an entry the helper sends for the list and search. The rest is
// read only for the entry you select.
var LIST_CHARS = 2000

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

// Control characters but tab and newline, and the characters that reorder or
// hide text (bidi marks, overrides and isolates, zero-width spaces, line and
// paragraph separators, tags). Without them a clip can't look like something
// it isn't. The helper takes them out too, with the same list, and counts
// them so the preview can say so.
var UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2028\u2029\u2060-\u206f\ufeff\ufff9-\ufffb]|\udb40[\udc00-\udc7f]/g

function clean(text) {
  return String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n").replace(UNSAFE, "")
}

// One line for a list row, from the start of the text.
function oneLine(text) {
  var s = text.slice(0, 600).replace(/\s+/g, " ").trim()
  return s.length > 200 ? s.slice(0, 199) + "…" : s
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
// and nothing a clip says should pick files to send. This decides what is
// shown as a link; the helper checks again before opening one.
function safeLink(text) {
  var s = String(text || "").trim()
  if (s.length > 2048 || /[\s\u0000-\u001f\u007f-\u009f<>"'`\\]/.test(s)) return ""
  // A plain host name and port: no user name or password before an @, which
  // can make an address look like it goes somewhere else.
  if (/^https?:\/\/[a-z0-9](?:[a-z0-9.\-]{0,251}[a-z0-9])?(?::[0-9]{1,5})?(?:[\/?#]|$)/i.test(s)) return s
  if (/^mailto:[a-z0-9._+\-]{1,64}@[a-z0-9.\-]{1,253}$/i.test(s)) return s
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

// Whether the whole text could be JSON. The helper has the last word: it
// tidies only what really parses.
function maybeJson(text) { return /^\s*[\[{]/.test(text) }

// ---------------------------------------------------------------- entries

// The helper's entry ({ i, key, type, text, length, lines, hidden, paths,
// files, path, mime, width, height, bytes }) with its kind, its search text and how
// it is shown.
function prepare(e, pinned) {
  var type = e.type === "image" ? "image" : (e.type === "file" ? "file" : "text")
  var text = type === "text" ? clean(e.text) : ""
  var length = Number(e.length) || 0
  var complete = length <= LIST_CHARS
  var kind = type
  var colour = null, link = ""
  if (type === "text") {
    var t = complete && length <= 2048 ? text.trim() : ""
    if (t && t.indexOf("\n") === -1 && (colour = parseColour(t))) kind = "colour"
    else if (t && t.indexOf("\n") === -1 && (link = safeLink(t))) kind = "link"
    else if (looksLikeCode(text, complete)) kind = "code"
  }
  var paths = type === "file" && Array.isArray(e.paths) ? e.paths.slice(0, 20).map(clean) : []
  var mime = clean(e.mime)
  var size = Number(e.width) > 0 && Number(e.height) > 0 ? Number(e.width) + " × " + Number(e.height) : ""
  var title = kind === "image" ? (size ? "Image, " + size : "Image")
            : kind === "file" ? (paths.length === 1 ? baseName(paths[0]) : (Number(e.files) || paths.length) + " files")
            : oneLine(text)
  var out = {
    i: Number(e.i), key: String(e.key || ""), kind: kind, text: text, length: length, lines: Number(e.lines) || 1,
    complete: complete, hidden: Number(e.hidden) || 0, paths: paths, path: kind === "image" ? String(e.path || "") : "",
    mime: mime, size: size, width: Number(e.width) || 0, height: Number(e.height) || 0, bytes: Number(e.bytes) || 0, colour: colour, link: link, pinned: !!pinned,
    title: title || "(only hidden characters)",
    search: (kind === "file" ? paths.join(" ") : kind === "image" ? "image screenshot picture " + mime + " " + size : text).toLowerCase()
  }
  // What a row shows, worked out once here and not on every key.
  out.icon = ICONS[kind]
  out.subtitle = describe(out)
  out.swatch = colour ? colourFormats({ r: colour.r, g: colour.g, b: colour.b }).hex : ""
  return out
}

function baseName(path) {
  var s = String(path || "").replace(/\/+$/, "")
  return s.slice(s.lastIndexOf("/") + 1) || s
}

function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s") }

function fileSize(bytes) {
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : bytes >= 1024 ? Math.round(bytes / 1024) + " KB" : plural(bytes, "byte")
}

function imageType(e) { return e.mime.replace(/^image\//, "").toUpperCase() }

// Subtitle: "Link · github.com", "Text · 3 lines", "Colour · rgb(230, 163, 71)".
function describe(e) {
  var detail
  if (e.kind === "link") detail = linkHost(e.link)
  else if (e.kind === "colour") { var f = colourFormats(e.colour); detail = isHex(e) ? f.rgb : f.hex }
  else if (e.kind === "file") detail = e.paths.length === 1 ? e.paths[0] : e.paths.slice(0, 2).map(baseName).join(", ")
  else if (e.kind === "image") detail = imageType(e)
  else detail = e.lines > 1 ? plural(e.lines, "line") : plural(e.length, "character")
  return NAMES[e.kind] + (detail ? " · " + detail : "")
}

// The rows under the preview: [{ label, value, warn }].
function details(e) {
  var out = [{ label: "Kind", value: NAMES[e.kind] }]
  function add(label, value, warn) { out.push({ label: label, value: value, warn: !!warn }) }
  if (e.kind === "colour") {
    var f = colourFormats(e.colour)
    add("Hex", f.hex); add("RGB", f.rgb); add("HSL", f.hsl)
  } else if (e.kind === "link") add("Opens", linkHost(e.link))
  else if (e.kind === "image") {
    if (e.size) add("Size", e.size)
    if (e.bytes) add("File", imageType(e) + ", " + fileSize(e.bytes))
  } else if (e.kind !== "file") add("Length", plural(e.length, "character") + (e.lines > 1 ? ", " + plural(e.lines, "line") : ""))
  if (e.hidden) add("Careful", plural(e.hidden, "hidden character") + ", not shown here but pasted", true)
  if (e.pinned) add("Pinned", "Kept until you unpin it")
  return out
}

function isHex(e) { return e.text.trim().charAt(0) === "#" }

// The second action (Alt+Enter) for an entry, or null.
function secondary(e) {
  if (!e) return null
  if (e.kind === "link" || (e.kind === "image" && e.path)) return { id: "open", label: "Open" }
  if (e.kind === "file") return { id: "open", label: "Show in folder" }
  if (e.kind === "colour") return { id: "colour", label: isHex(e) ? "Copy as RGB" : "Copy as hex" }
  if (e.kind === "code" && maybeJson(e.text)) return { id: "tidy", label: "Copy tidied" }
  return null
}

// Whether the preview needs more than the list holds: the rest of a long
// entry, or JSON tidied.
function needsPreview(e) {
  return e.kind !== "image" && e.kind !== "file" && (!e.complete || (e.kind === "code" && maybeJson(e.text)))
}

// The text Alt+Enter copies for a colour: rgb() for a hex value, hex otherwise.
function otherColourFormat(e) {
  var f = colourFormats(e.colour)
  return isHex(e) ? f.rgb : f.hex
}

// The kind Tab (or Shift+Tab, step -1) goes to from `id`.
function nextFilter(id, step) {
  for (var i = 0; i < FILTERS.length; i++)
    if (FILTERS[i].id === id) return FILTERS[(i + step + FILTERS.length) % FILTERS.length].id
  return "all"
}

// Every word must appear somewhere in the entry, in any order.
function matches(e, words) {
  for (var i = 0; i < words.length; i++) if (e.search.indexOf(words[i]) === -1) return false
  return true
}

function words(q) {
  return String(q || "").toLowerCase().split(/\s+/).filter(function(w) { return w })
}

// The helper's list made into entries: pins first, then history, newest
// first, with an entry that is pinned shown once, as the pin. `known` is the
// list from before: what was already worked out is used again, so one new copy
// costs one entry's work and not five hundred.
function build(data, known) {
  var before = {}, seen = {}, out = [], i
  for (i = 0; known && i < known.length; i++) before[(known[i].pinned ? "p" : "h") + known[i].key] = known[i]
  function add(list, pinned) {
    for (var j = 0; Array.isArray(list) && j < list.length; j++) {
      var e = list[j]
      if (!e || typeof e !== "object" || !e.key || seen[e.key]) continue
      seen[e.key] = true
      var old = before[(pinned ? "p" : "h") + e.key]
      if (old && old.kind !== "image") { old.i = Number(e.i); out.push(old) }
      else out.push(prepare(e, pinned))
    }
  }
  add(data && data.pins, true)
  add(data && data.entries, false)
  return out
}
