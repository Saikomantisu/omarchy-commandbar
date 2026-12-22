import Quickshell
import Quickshell.Io
import QtQuick
import "../lib/Clip.js" as Clip

// Omarchy's clipboard history and your pins, read by bin/commandbar-clipboard.
// The helper runs when the bar opens and reads the files only when they have
// changed since. What's kept here is small and has a limit: at most 500
// entries of 2,000 characters, 50 pins, and one preview. The full text and
// images stay on disk until an entry is selected or pasted.
//
// Requests are piped to the helper's stdin, never put in its arguments, which
// anyone on the machine can read in /proc/<pid>/cmdline. Nothing here logs or
// shows a notification with a clip in it.
Item {
  id: clipboard
  required property var helpers      // services/Helpers.qml
  property bool active: true

  // What the provider gets: { loaded, available, problem, entries }.
  property var history: ({ loaded: false, available: false, problem: "", entries: [] })
  property string stamp: ""

  // The selected entry's text when the list holds only its start, or when it
  // is JSON to be tidied: { key, text, cut, json }.
  property var preview: null
  property string wanted: ""       // key of the entry the preview is for

  signal updated()

  function command(action) { return clipboard.helpers.command("commandbar-clipboard", ["-I"]).concat(action) }

  onActiveChanged: if (!clipboard.active) clipboard.clear()

  function clear() {
    clipboard.history = { loaded: false, available: false, problem: "", entries: [] }
    clipboard.stamp = ""
    clipboard.forgetPreview()
    clipboard.updated()
  }

  function forgetPreview() {
    debounce.stop()
    debounce.request = null
    clipboard.wanted = ""
    clipboard.preview = null
  }

  // ---------------------------------------------------------------- list

  property bool again: false       // asked for while a list was already on its way

  function refresh() {
    if (!clipboard.active) return
    if (lister.running) { clipboard.again = true; return }
    lister.command = clipboard.command("list").concat(clipboard.stamp)
    lister.running = true
  }

  Process {
    id: lister
    stdout: StdioCollector { id: listOut; waitForEnd: true }
    onExited: function(exitCode) {
      var data = null
      if (exitCode === 0) try { data = JSON.parse(String(listOut.text || "")) } catch (e) {}
      if (clipboard.active && data === null && !clipboard.history.loaded)
        data = { problem: "The clipboard helper didn't run" }
      if (clipboard.active && data && !data.unchanged) {
        clipboard.stamp = String(data.stamp || "")
        clipboard.history = { loaded: true, available: data.available === true, problem: String(data.problem || ""),
                            entries: Clip.build(data, clipboard.history.entries) }
        clipboard.updated()
      }
      if (clipboard.again) { clipboard.again = false; clipboard.refresh() }
    }
  }

  // ---------------------------------------------------------------- preview

  function select(entry) {
    var key = entry ? (entry.pinned ? "pin:" : "") + entry.key : ""
    if (key === clipboard.wanted) return
    clipboard.forgetPreview()
    clipboard.wanted = key
    if (!entry || !Clip.needsPreview(entry)) return
    // Waits for a pause, so holding an arrow key doesn't start a process a row.
    debounce.request = clipboard.requestFor(entry)
    debounce.restart()
  }

  Timer {
    id: debounce
    property var request: null
    interval: 60
    onTriggered: {
      if (previewer.running || !debounce.request) return   // onExited comes back here
      previewer.key = clipboard.wanted
      previewer.input = JSON.stringify(debounce.request)
      debounce.request = null
      previewer.stdinEnabled = true
      previewer.running = true
    }
  }

  Process {
    id: previewer
    property string key: ""
    property string input: ""
    command: clipboard.command("preview")
    stdout: StdioCollector { id: previewOut; waitForEnd: true }
    onStarted: {
      previewer.write(previewer.input)
      previewer.input = ""
      previewer.stdinEnabled = false
    }
    onExited: function(exitCode) {
      if (exitCode === 0 && previewer.key === clipboard.wanted) {
        try {
          var data = JSON.parse(String(previewOut.text || ""))
          clipboard.preview = { text: Clip.clean(data.text), cut: data.cut === true, json: data.json === true }
        } catch (e) {}
      }
      if (debounce.request && !debounce.running) debounce.restart()
    }
  }

  // ---------------------------------------------------------------- actions

  function requestFor(entry) {
    return entry.pinned ? { key: entry.key, pin: true } : { key: entry.key, i: entry.i }
  }

  property var queue: []           // [{ action, input }], run one at a time, in order

  function run(action, request) {
    if (clipboard.queue.length >= 8) return
    clipboard.queue.push({ action: action, input: JSON.stringify(request) })
    if (!actor.running) clipboard.next()
  }

  function next() {
    var job = clipboard.queue.shift()
    if (!job) return
    actor.action = job.action
    actor.input = job.input
    actor.command = clipboard.command(job.action)
    actor.stdinEnabled = true
    actor.running = true
  }

  // "paste", "copy", "open" or "tidy".
  function act(action, entry) { clipboard.run(action, clipboard.requestFor(entry)) }
  function copyText(text) { clipboard.run("copy", { text: text }) }
  function togglePin(entry) { clipboard.run(entry.pinned ? "unpin" : "pin", clipboard.requestFor(entry)) }

  Process {
    id: actor
    property string action: ""
    property string input: ""
    stderr: StdioCollector { id: actorErr; waitForEnd: true }
    onStarted: {
      actor.write(actor.input)
      actor.input = ""
      actor.stdinEnabled = false
    }
    onExited: function(exitCode) {
      // Exit code 3 is a refusal, whose reason is a fixed sentence, never part
      // of a clip.
      var reason = String(actorErr.text || "").trim()
      if (exitCode === 3 && reason)
        Quickshell.execDetached(["notify-send", "-a", "Command Bar", "Clipboard", reason])
      if (actor.action === "pin" || actor.action === "unpin") clipboard.refresh()
      clipboard.next()
    }
  }
}
