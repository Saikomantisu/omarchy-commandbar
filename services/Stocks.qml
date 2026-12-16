import Quickshell.Io
import QtQuick

// Live stock quotes & 24h intraday series via bin/commandbar-stock.
// Debounces typing (240ms) and caches each ticker for 30s so navigating or
// reopening is instant.
Item {
  id: stocks

  required property string helper

  property string activeSymbol: ""
  property string requestedSymbol: ""
  property var quote: null
  property bool loading: false
  property string error: ""
  property string buf: ""
  property var cache: ({})

  signal updated()

  function request(symbol, force) {
    var sym = String(symbol || "").trim().replace(/^\$/, "").toUpperCase()
    if (!sym) {
      clear()
      return
    }
    var changed = (sym !== stocks.activeSymbol)
    stocks.activeSymbol = sym

    var cached = stocks.cache[sym]
    if (!force && cached && (Date.now() - cached.ts) < 30000) {
      debounce.stop()
      if (proc.running && stocks.requestedSymbol !== sym) proc.signal(15)
      stocks.quote = cached.data
      stocks.loading = false
      stocks.error = ""
      if (changed) stocks.updated()
      return
    }

    if (force) {
      debounce.stop()
      startFetch(sym)
      return
    }

    if (changed) {
      stocks.error = ""
      stocks.loading = true
      debounce.restart()
    } else if (!stocks.loading && !stocks.quote && !stocks.error && !debounce.running) {
      stocks.loading = true
      debounce.restart()
    }
  }

  function clear() {
    debounce.stop()
    if (proc.running) proc.signal(15)
    var had = stocks.activeSymbol !== "" || stocks.loading || stocks.error !== ""
    stocks.activeSymbol = ""
    stocks.loading = false
    stocks.error = ""
    if (had) stocks.updated()
  }

  function startFetch(sym) {
    if (!sym) return
    if (proc.running) {
      if (stocks.requestedSymbol === sym) return
      proc.signal(15)
    }
    stocks.requestedSymbol = sym
    stocks.buf = ""
    stocks.error = ""
    stocks.loading = true
    proc.running = true
    stocks.updated()
  }

  Timer {
    id: debounce
    interval: 240
    repeat: false
    onTriggered: {
      if (stocks.activeSymbol) stocks.startFetch(stocks.activeSymbol)
    }
  }

  Process {
    id: proc
    command: ["/usr/bin/python3", "-I", "-S", stocks.helper, stocks.requestedSymbol]
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (stocks.buf.length < 131072) stocks.buf += chunk
      }
    }
    onExited: {
      var sym = stocks.requestedSymbol
      if (sym !== stocks.activeSymbol) return
      stocks.loading = false
      var data = null
      try { data = JSON.parse(stocks.buf) } catch (e) {}
      if (!data || !data.ok) {
        stocks.quote = null
        stocks.error = (data && data.error) ? String(data.error) : ("Could not load $" + sym)
        stocks.updated()
        return
      }
      var nextCache = Object.assign({}, stocks.cache)
      nextCache[sym] = { ts: Date.now(), data: data }
      stocks.cache = nextCache
      stocks.quote = data
      stocks.error = ""
      stocks.updated()
    }
  }
}
