import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "lib/Engine.js" as Engine
import "lib/Clip.js" as Clip
import "services"
import "ui"

// Spotlight-style command bar. This file holds the bar's state and the card
// it draws; the data it needs (exchange rates, zone offsets, apps, files…) comes
// from services/, the pieces of the card are in ui/, and what a query
// *means* is decided by the providers in providers/, run through
// lib/Engine.js.
Item {
  id: root

  property var shell: null
  property var manifest: null

  property bool opened: false
  property int selectedIndex: 0
  property var results: []

  readonly property string home: Quickshell.env("HOME")
  readonly property string pluginDir: String(Qt.resolvedUrl(".")).replace(/^file:\/\//, "").replace(/\/$/, "")
  readonly property string userConfigPath: home + "/.config/omarchy/extensions/commandbar.json"

  property var defaultConfig: ({})
  property var userConfig: ({})
  property string configError: ""   // why the user's file can't be read
  readonly property var config: Engine.deepMerge(defaultConfig, userConfig)

  property var emojis: []           // Omarchy's emojis.json: [{ e, k }]

  // The search field's TextInput, for the code below that reads and sets it.
  property alias input: search.input

  // Menu surface tokens, so themes that style the Omarchy menu style this too.
  // "opaque" drops the theme's transparency, for reading over busy windows.
  property color background: config.opaque === true ? Qt.alpha(Commons.Color.menu.background, 1) : Commons.Color.menu.background
  property color foreground: Commons.Color.menu.text
  property color border: Commons.Color.menu.border
  property var borderSpec: Border.surfaceSpec("menu", "border", border, Math.max(1, Style.space(2)))
  property color scrim: Commons.Color.menu.scrim
  property color selectedBackground: Commons.Color.menu.selectedBackground
  property color selectedText: Commons.Color.menu.selectedText
  readonly property int cornerRadius: Style.cornerRadius
  property string fontFamily: Style.font.menuFamily
  property int contentMargin: Style.spacing.panelPadding
  readonly property int inputFont: Style.font.heading
  property int inputHeight: Math.max(Style.space(38), inputFont + Style.spacing.controlPaddingY * 2)
  property int rowHeight: Math.max(Style.space(48), Style.font.subtitle + Style.font.bodySmall + Style.spacing.md * 2)
  property int heroHeight: Math.max(Style.space(76), Style.font.displayLarge + Style.font.bodySmall + Style.spacing.md * 3)
  property int sectionHeight: Math.max(Style.space(26), Style.font.caption + Style.spacing.md * 2)
  property int footerHeight: Math.max(Style.space(32), Style.font.caption + Style.spacing.md * 2)
  readonly property int tileSize: Math.max(Style.space(30), Style.font.iconLarge + Style.space(12))
  readonly property int tileRadius: root.cornerRadius > 0 ? Style.space(7) : 0
  // Results show up to 7 rows before scrolling; the ? list is allowed to
  // grow so it fits without scrolling, as far as the screen allows.
  readonly property int maxRows: 7
  // Alt+1 … Alt+9 run the first nine results; the ? list doesn't have them.
  // Clipboard mode, where rows are narrow and Alt+P pins, doesn't either.
  readonly property int quickKeys: root.showingHelp || root.clipMode ? 0 : 9
  readonly property bool showingHelp: root.rows.length > 0 && !!root.rows[0].help
  readonly property var selectedRow: root.rows[root.selectedIndex] || null
  readonly property bool noResults: root.rows.length === 0 && input.text.trim() !== ""
  property var mode: null           // { label, icon } while a prefix like ":" or "w " is typed
  // "v …" widens the card and puts a preview beside the list, at a fixed
  // height so it doesn't jump about while you type.
  readonly property bool clipMode: !!root.mode && root.mode.id === "clipboard"
  readonly property var selectedClip: root.clipMode && root.selectedRow ? root.selectedRow.clip : null
  property string clipFilter: "all"
  readonly property int paneHeight: Math.min(Style.space(430), Math.round(panel.height * 0.55))
  onClipModeChanged: if (!root.clipMode) root.clipFilter = "all"
  onSelectedClipChanged: clipboard.select(root.opened ? root.selectedClip : null)
  // "?" does the same with topics and examples, unless the screen is too narrow
  // for both; then it's one list, a topic at a time.
  readonly property bool panesFit: panel.width - Style.gapsOut * 2 >= Style.space(720)
  readonly property bool helpPane: !!root.mode && root.mode.id === "help" && root.panesFit
  property var helpTopics: []
  property var helpInfo: null
  property int helpTotal: 0         // topics there are, before a search
  // As tall as the clipboard's panes, in whole rows, whatever a search finds.
  readonly property int helpHeight: Math.max(3, Math.min(root.helpTotal, Math.round(root.paneHeight / root.rowHeight))) * root.rowHeight
  // The example you're trying: { text, from, index }. Until you edit or close,
  // Esc goes back to it, at row `index` of the help query `from`.
  property var helpReturn: null
  onPanesFitChanged: root.refresh()
  onSelectedIndexChanged: root.updateHelp()
  // Last pointer position in window coordinates. Rows only take the selection
  // on hover when this changes, so a list that grows or scrolls under a
  // resting pointer (the tall ? list) doesn't move the selection.
  property point lastPointer: Qt.point(-1, -1)
  function pointerMoved(p) {
    if (p.x === root.lastPointer.x && p.y === root.lastPointer.y) return false
    var first = root.lastPointer.x < 0
    root.lastPointer = Qt.point(p.x, p.y)
    return !first
  }
  function rowSize(row) {
    return (row.hero ? root.heroHeight : root.rowHeight) + (row.section ? root.sectionHeight : 0)
  }
  readonly property real listHeight: {
    var total = 0
    for (var i = 0; i < root.rows.length && (root.showingHelp || i < root.maxRows); i++)
      total += root.rowSize(root.rows[i])
    return Math.min(total, panel.height * 0.6)
  }
  property int cardWidth: Math.min(Style.space(root.clipMode || root.helpPane ? 880 : 640), panel.width - Style.gapsOut * 2)

  // Nothing is listed until there's a query, so an empty bar is just the input.
  readonly property var rows: results

  // ---------------------------------------------------------------- lifecycle

  // payloadJson may carry a starting query, so a keybind or script can open
  // the bar in a mode: '{"query": ":"}' for emoji, '{"query": "kill "}'.
  function open(payloadJson) {
    var payload = {}
    try { payload = JSON.parse(payloadJson || "{}") || {} } catch (e) {}
    if (typeof payload.query === "string") {
      input.text = payload.query
      input.cursorPosition = payload.query.length
    }
    root.opened = true
    root.selectedIndex = 0
    root.lastPointer = Qt.point(-1, -1)
    zones.refresh()
    windows.refresh()
    bookmarks.refresh()   // new bookmarks, or a different default browser
    clipboard.refresh()   // reads the history again only if it has changed
    files.forget()   // files may have come and gone since
    t3.refresh()
    agent.refresh()   // picked up when it changes, even after the shell started
    root.recompute()   // the kept query may be time-sensitive ("time", "3pm to tokyo")
    clipboard.select(root.selectedClip)
    // Like Spotlight: the last query comes back selected, so typing replaces it
    // and an arrow key keeps it.
    var given = typeof payload.query === "string"
    Qt.callLater(function() { input.forceActiveFocus(); if (!given) input.selectAll() })
  }

  function close() {
    root.opened = false
    clipboard.forgetPreview()
    root.helpReturn = null
    root.saveLastQuery()
  }

  function dismiss() {
    root.opened = false
    clipboard.forgetPreview()
    root.helpReturn = null
    root.saveLastQuery()
    if (root.shell && typeof root.shell.hide === "function")
      root.shell.hide((root.manifest && root.manifest.id) || "io.github.saikomantisu.commandbar")
  }

  // After an action (open, run, copy) the bar starts empty next time; only a
  // plain close (Esc, clicking outside) keeps the query for later.
  function finish() {
    input.text = ""
    root.selectedIndex = 0
    root.dismiss()
  }

  function toggle() {
    if (root.opened) root.dismiss()
    else root.open("{}")
  }

  // ---------------------------------------------------------------- queries

  function engineServices() {
    return {
      rates: rates.latest,
      ratesStatus: rates.status,
      zones: zones.offsets,
      localZone: zones.local,
      emojis: root.emojis,
      processes: processes.list,
      apps: apps.list,
      windows: windows.list,
      bookmarks: bookmarks.list,
      browserName: bookmarks.browserName,
      launches: apps.launches,
      agent: agent.name,
      t3: { installed: t3.installed, threads: t3.threads, limits: t3.limits },
      configError: root.configError,
      files: files.result,
      folder: files.folder,
      clipboard: clipboard.history,
      clipFilter: root.clipFilter,
      home: root.home,
      requestProcesses: processes.request,
      requestRates: rates.refresh,
      requestFiles: files.request,
      requestFolder: files.browse,
      requestT3Threads: t3.requestThreads,
      requestT3Limits: t3.requestLimits,
      uuid: uuids.next,
      requestUuid: uuids.request,
      helpPanes: root.panesFit
    }
  }

  function recompute() {
    root.results = Engine.run(input.text, root.config, root.engineServices())
    root.mode = Engine.mode(input.text, root.config, { t3: { installed: t3.installed } })
    if (root.selectedIndex >= root.rows.length) root.selectedIndex = Math.max(0, root.rows.length - 1)
    if (root.rows.length > 0) list.positionViewAtIndex(root.selectedIndex, ListView.Contain)
    root.updateHelp()
  }

  // Set only when they differ, so the panes keep their scroll position.
  function updateHelp() {
    var next = root.helpPane && root.opened
      ? Engine.helpPanes(input.text.replace(/^\s*\?/, ""), root.selectedIndex, root.config, root.engineServices())
      : { total: 0, topics: [], info: null }
    root.helpTotal = next.total
    if (JSON.stringify(next.topics) !== JSON.stringify(root.helpTopics)) root.helpTopics = next.topics
    if (JSON.stringify(next.info) !== JSON.stringify(root.helpInfo)) root.helpInfo = next.info
  }

  // A service's data changed: show it if the bar is open.
  function refresh() {
    if (root.opened) root.recompute()
  }

  // The clipboard was read again: stay on the entry that was selected, unless
  // it was the first, where the newest copy belongs.
  function refreshClips() {
    if (!root.opened) return
    var clip = root.selectedIndex > 0 && root.selectedRow ? root.selectedRow.clip : null
    root.recompute()
    if (!clip) return
    for (var i = 0; i < root.rows.length; i++) {
      if (!root.rows[i].clip || root.rows[i].clip.key !== clip.key) continue
      root.selectedIndex = i
      list.positionViewAtIndex(i, ListView.Contain)
      return
    }
  }

  // T3 answered again: Enter still does what the selected row says.
  function refreshT3() {
    if (!root.opened) return
    var before = root.selectedRow
    root.recompute()
    root.selectedIndex = Engine.sameRow(root.rows, before)
    if (root.rows.length > 0) list.positionViewAtIndex(root.selectedIndex, ListView.Contain)
  }

  // Threads and limits change while you look at them.
  Timer {
    interval: 30000
    repeat: true
    running: root.opened && !!root.mode && root.mode.id === "t3"
    onTriggered: root.refreshT3()
  }

  function move(delta) {
    var n = root.rows.length
    if (n === 0) return
    root.selectedIndex = (root.selectedIndex + delta + n) % n
    list.positionViewAtIndex(root.selectedIndex, ListView.Contain)
  }

  function complete(row) {
    var text = row.complete
    if (!text) return false
    if (row.helpTopic) root.helpReturn = root.whereInHelp(row)   // before the text changes
    input.text = text
    // Example-style commands ("12*8 + 15%") come in selected, so the answer
    // shows right away and typing replaces it; mode prefixes (":", "kill ")
    // leave the cursor at the end.
    if (row.select) input.selectAll()
    else input.cursorPosition = text.length
    root.selectedIndex = 0
    return true
  }

  function whereInHelp(row) {
    if (!root.helpPane || !root.helpInfo) return { text: row.complete, from: input.text, index: root.selectedIndex }
    var at = root.helpInfo.examples.map(function(e) { return e.complete }).indexOf(row.complete)
    return { text: row.complete, from: "?" + row.helpTopic, index: Math.max(0, at) }
  }

  function returnToHelp() {
    var back = root.helpReturn
    root.helpReturn = null
    input.text = back.from
    input.cursorPosition = input.text.length
    root.selectedIndex = Math.max(0, Math.min(back.index, root.rows.length - 1))
    if (root.rows.length > 0) list.positionViewAtIndex(root.selectedIndex, ListView.Contain)
  }

  function activate(index) {
    var row = root.rows[index]
    if (!row) return
    if (row.clip) { root.finish(); clipboard.act("paste", row.clip); return }
    if (row.run) {
      root.finish()
      if (row.run.kind === "app") apps.launch(row.run.target, row.run.action)
      else if (row.run.kind === "window") windows.switchTo(row.run.target)
      else if (row.run.kind === "open") Quickshell.execDetached(["xdg-open", row.run.target])
      else if (row.run.kind === "t3") t3.open(row.run.target)
      else if (row.run.kind === "agent") Quickshell.execDetached([root.pluginDir + "/bin/commandbar-agent", row.run.target])
      else Quickshell.execDetached(["bash", "-c", row.run.target])
      return
    }
    if (row.complete && !row.copy) { root.complete(row); return }
    if (!row.copy) return
    root.finish()
    copier.text = String(row.copy)
    copier.stdinEnabled = true
    copier.running = true
  }

  // ---------------------------------------------------------------- clipboard mode

  function copyClip() {
    var clip = root.selectedClip
    if (!clip) return
    root.finish()
    clipboard.act("copy", clip)
  }

  // Alt+Enter: open, show in folder, copy a colour the other way, tidy JSON.
  function secondClip() {
    var clip = root.selectedClip, second = Clip.secondary(clip)
    if (!second) return
    root.finish()
    if (second.id === "colour") clipboard.copyText(Clip.otherColourFormat(clip))
    else clipboard.act(second.id, clip)
  }

  function pinClip() {
    if (root.selectedClip) clipboard.togglePin(root.selectedClip)
  }

  function setClipFilter(id) {
    if (root.clipFilter === id) return
    root.clipFilter = id
    root.selectedIndex = 0
    root.recompute()
    list.positionViewAtBeginning()
  }

  function scrollPreview(pages) { clipPreview.scroll(pages) }

  // What's copied (a decoded base64 secret, a file's path) is piped to
  // wl-copy's stdin, never put in its arguments, so it can't be read from
  // /proc/<pid>/cmdline. wl-copy reads it, then serves it in the background.
  Process {
    id: copier
    property string text: ""
    command: ["wl-copy"]
    onStarted: {
      copier.write(copier.text)
      copier.stdinEnabled = false
    }
  }

  // What Enter does to a row, for the footer: "Open", "Switch", "Copy"…
  function actionLabel(row) {
    if (!row) return ""
    if (row.topic && root.helpPane) return "Browse examples"
    if (row.actionLabel) return row.actionLabel
    var label = ""
    if (row.run) label = row.run.label || (row.run.kind === "open" ? "open" : "run")
    else if (row.complete && !row.copy) label = "try it"
    else if (row.copy) label = "copy"
    return label ? label.charAt(0).toUpperCase() + label.slice(1) : ""
  }

  // Tab fills the query in when that's something other than what Enter does.
  function canComplete(row) {
    return !!row && !!row.complete && !!(row.run || row.copy)
  }

  // Inside a help topic ("?units") or a help search, Esc and Backspace go
  // back to the topics, on the one you were in, instead of editing the text.
  readonly property bool inHelpTopic: /^\s*\?\s*\S/.test(input.text)
  function helpBack() {
    var row = root.selectedRow
    root.toTopics(row ? row.helpTopic || row.topic : "")
  }

  function toTopics(id) {
    input.text = "?"
    input.cursorPosition = 1
    var at = 0
    for (var i = 0; i < root.rows.length; i++) if (id && root.rows[i].topic === id) at = i
    root.selectedIndex = at
    if (root.rows.length > 0) list.positionViewAtIndex(at, ListView.Contain)
  }

  // A click on a topic: select it, keeping a search that lists it.
  function showTopic(id) {
    for (var i = 0; i < root.rows.length; i++) if (root.rows[i].topic === id) { root.selectedIndex = i; return }
    root.toTopics(id)
  }

  onConfigChanged: {
    if (root.opened) root.recompute()
    zones.invalidate()   // the zone list may have changed
    hotkey.ensure()
  }

  // ---------------------------------------------------------------- services

  CacheFiles { id: cacheFiles; helper: root.pluginDir + "/bin/commandbar-cache" }
  HotkeyBinding { id: hotkey; config: root.config; ready: root.configsLoaded }
  Rates { id: rates; cache: cacheFiles; onUpdated: root.refresh() }
  Zones { id: zones; config: root.config; onUpdated: root.refresh() }
  Agent { id: agent; onUpdated: root.refresh() }
  Processes { id: processes; onUpdated: root.refresh() }
  Apps { id: apps; cache: cacheFiles; onUpdated: root.refresh() }
  Windows { id: windows; onUpdated: root.refresh() }
  Bookmarks { id: bookmarks; helper: root.pluginDir + "/bin/commandbar-bookmarks"; config: root.config; onUpdated: root.refresh() }
  Clipboard {
    id: clipboard
    helper: root.pluginDir + "/bin/commandbar-clipboard"
    active: root.configsLoaded && Engine.providerOn(root.config, "clipboard")
    onUpdated: root.refreshClips()
  }
  T3 { id: t3; helper: root.pluginDir + "/bin/commandbar-t3"; on: root.configsLoaded && Engine.providerOn(root.config, "t3"); onUpdated: root.refreshT3() }
  Files { id: files; onUpdated: root.refresh() }
  Uuids { id: uuids; onUpdated: root.refresh() }

  // ---------------------------------------------------------------- config

  // Both config files report in before the hotkey is first bound, so a user's
  // own "hotkey" is used from the start.
  property int configLoads: 0
  property bool configsLoaded: false
  function configLoaded() {
    root.configLoads++
    if (root.configLoads >= 2) root.configsLoaded = true
  }

  FileView {
    path: root.pluginDir + "/config.default.json"
    watchChanges: true
    printErrors: false
    onLoaded: {
      try { root.defaultConfig = Engine.parseJsonc(text()) }
      catch (e) { console.warn("commandbar: bad config.default.json: " + e) }
      root.configLoaded()
    }
    onFileChanged: reload()
  }

  FileView {
    path: root.userConfigPath
    watchChanges: true
    printErrors: false
    onLoaded: {
      try { root.userConfig = Engine.parseJsonc(text()); root.configError = "" }
      catch (e) { console.warn("commandbar: bad " + root.userConfigPath + ": " + e); root.configError = String(e); root.userConfig = ({}) }
      root.configLoaded()
    }
    onLoadFailed: { root.userConfig = ({}); root.configError = ""; root.configLoaded() }
    onFileChanged: reload()
  }

  // ---------------------------------------------------------------- last query

  // Kept in memory between opens (the plugin stays loaded) and written to the
  // cache on close so it also survives a shell restart. Long queries are cut
  // so they stay under the helper's 4 KiB cap.
  property bool lastQueryLoaded: false
  property string savedQuery: ""

  function saveLastQuery() {
    var text = input.text.slice(0, 1000)
    if (!root.lastQueryLoaded || root.savedQuery === text) return
    root.savedQuery = text
    cacheFiles.write("last-query", text)
  }

  function loadLastQuery(text) {
    root.savedQuery = text
    if (!root.lastQueryLoaded && !input.text) input.text = text.replace(/\n+$/, "")
    root.lastQueryLoaded = true
  }

  Component.onCompleted: cacheFiles.read("last-query", root.loadLastQuery)

  // ---------------------------------------------------------------- emoji

  FileView {
    path: Quickshell.env("OMARCHY_PATH") + "/shell/plugins/emojis/emojis.json"
    printErrors: false
    onLoaded: {
      try {
        var data = JSON.parse(text())
        root.emojis = Array.isArray(data) ? data : []
      } catch (e) {
        console.warn("commandbar: bad emojis.json: " + e)
      }
    }
  }

  // ---------------------------------------------------------------- UI

  PanelWindow {
    id: panel
    visible: root.opened
    anchors { top: true; bottom: true; left: true; right: true }
    color: "transparent"
    WlrLayershell.namespace: "omarchy-commandbar"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    exclusionMode: ExclusionMode.Ignore

    Rectangle {
      anchors.fill: parent
      color: root.scrim
    }

    MouseArea {
      anchors.fill: parent
      onClicked: root.dismiss()
    }

    BorderSurface {
      id: card
      width: root.cardWidth
      height: contentTopInset + contentBottomInset + layout.implicitHeight
      radius: root.cornerRadius
      anchors.horizontalCenter: parent.horizontalCenter
      y: Math.round(panel.height * 0.22)
      color: root.background
      borderSpec: root.borderSpec
      padding: root.contentMargin
      Behavior on height { NumberAnimation { duration: 90; easing.type: Easing.OutCubic } }

      MouseArea { anchors.fill: parent; onClicked: {} }

      Column {
        id: layout
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.topMargin: card.contentTopInset
        anchors.rightMargin: card.contentRightInset
        anchors.leftMargin: card.contentLeftInset
        spacing: Style.spacing.md

        SearchField {
          id: search
          bar: root
          width: parent.width
        }

        Rectangle {
          width: parent.width
          height: 1
          color: root.foreground
          opacity: 0.1
          visible: root.rows.length > 0 || root.noResults
        }

        // ---------- nothing matched ----------
        Column {
          width: parent.width
          visible: root.noResults
          spacing: Style.space(4)
          topPadding: Style.spacing.md
          bottomPadding: Style.spacing.md

          Text {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            textFormat: Text.PlainText
            text: "Nothing matches \"" + input.text.trim() + "\""
            color: root.foreground
            opacity: 0.8
            font.family: root.fontFamily
            font.pixelSize: Style.font.subtitle
            elide: Text.ElideMiddle
          }

          Text {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: "Type ? to see what the bar understands"
            color: root.foreground
            opacity: 0.45
            font.family: root.fontFamily
            font.pixelSize: Style.font.bodySmall
          }
        }

        ClipFilters {
          bar: root
          width: parent.width
          visible: root.clipMode
        }

        Item {
          width: parent.width
          height: root.helpPane ? root.helpHeight : root.clipMode ? root.paneHeight : root.listHeight
          visible: root.rows.length > 0

          ListView {
            id: list
            visible: !root.helpPane
            width: root.clipMode ? Math.round(parent.width * 0.4) : parent.width
            height: parent.height
            model: root.rows
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            currentIndex: root.selectedIndex

            delegate: ResultRow {
              bar: root
              width: list.width
            }
          }

          HelpPanes {
            bar: root
            anchors.fill: parent
            visible: root.helpPane
            topics: root.helpTopics
            info: root.helpInfo
          }

          ClipPreview {
            id: clipPreview
            bar: root
            entry: root.selectedClip
            preview: clipboard.preview
            visible: root.clipMode
            anchors.left: list.right
            anchors.leftMargin: Style.spacing.md
            anchors.right: parent.right
            height: parent.height
          }
        }

        Footer {
          bar: root
          width: parent.width
          visible: root.rows.length > 0
        }
      }
    }
  }
}
