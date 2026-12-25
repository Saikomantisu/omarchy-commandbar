import Quickshell
import Quickshell.Io
import QtQuick

// T3 Code's threads and subscription limits, asked of bin/commandbar-t3 only
// while a "t3 " query is on screen and at most every 10 s. The last answer
// stays up while a new one loads. Whether T3 Code is there at all is checked
// each time the bar opens, so the feature shows up without a shell restart.
Item {
  id: t3
  required property string helper
  property bool on: false           // the feature is enabled in the config
  property bool installed: false
  property var threads: null        // [{ name, error, threads: [...] }], null until first read
  property var limits: null         // { error, accounts }, null until first read
  property string askedFor: ""      // the projects `threads` answers for
  property real threadsAt: 0
  property real limitsAt: 0
  readonly property int maxAge: 10000

  signal updated()

  function refresh() {
    if (t3.on && !check.running) check.running = true
  }

  onOnChanged: refresh()

  function requestThreads(projects) {
    if (threadsProc.running || projects.length === 0) return
    var key = JSON.stringify(projects)
    if (key === t3.askedFor && Date.now() - t3.threadsAt < t3.maxAge) return
    if (key !== t3.askedFor) t3.threads = null
    t3.askedFor = key
    threadsProc.command = [t3.helper, "threads"].concat(projects)
    threadsProc.running = true
  }

  function requestLimits() {
    if (limitsProc.running || Date.now() - t3.limitsAt < t3.maxAge) return
    limitsProc.running = true
  }

  function open(link) { Quickshell.execDetached([t3.helper, "open", link]) }

  function parse(text) {
    try { return JSON.parse(text) || {} }
    catch (e) { console.warn("commandbar: bad T3 Code output: " + e); return {} }
  }

  Process {
    id: check
    command: [t3.helper, "installed"]
    onExited: function(code) {
      if (t3.installed === (code === 0)) return
      t3.installed = code === 0
      t3.updated()
    }
  }

  Process {
    id: threadsProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var data = t3.parse(text)
        t3.threads = Array.isArray(data.projects) ? data.projects : [{ name: "", error: "Can't read T3 Code's threads", threads: [] }]
        t3.threadsAt = Date.now()
        t3.updated()
      }
    }
  }

  Process {
    id: limitsProc
    command: [t3.helper, "limits"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var data = t3.parse(text)
        t3.limits = Array.isArray(data.accounts) ? data : { error: "Can't read T3 Code's limits", accounts: [] }
        t3.limitsAt = Date.now()
        t3.updated()
      }
    }
  }
}
