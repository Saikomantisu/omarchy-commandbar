import QtQuick
import Quickshell.Io
import qs.Commons
import "../lib/Clip.js" as Clip

// The search input, with the mode chip a prefix puts up (Emoji, Windows,
// Search Google…) or, while it's empty, the "? for help" hint. The keys
// that move the selection and act on rows are handled here.
Item {
  id: field
  required property var bar
  property alias input: textInput

  height: bar.inputHeight

  // The keys that only clipboard mode ("v …") has. Ctrl+P already moves the
  // selection up, so pinning is Alt+P.
  function clipKey(event) {
    var bar = field.bar
    var enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter
    if (enter && event.modifiers & Qt.ControlModifier) bar.copyClip()
    else if (enter && event.modifiers & Qt.AltModifier) bar.secondClip()
    else if (event.key === Qt.Key_P && event.modifiers & Qt.AltModifier) bar.pinClip()
    else if (event.key === Qt.Key_Backtab) bar.setClipFilter(Clip.nextFilter(bar.clipFilter, -1))
    else if (event.key === Qt.Key_Tab) bar.setClipFilter(Clip.nextFilter(bar.clipFilter, 1))
    else if (event.key === Qt.Key_PageDown) bar.scrollPreview(1)
    else if (event.key === Qt.Key_PageUp) bar.scrollPreview(-1)
    else return false
    return true
  }

  // Paste goes through wl-paste instead of Qt's own, which reads the whole
  // clipboard on the shell's thread however big it is: an app offering an
  // endless clipboard would freeze the shell. This takes the first 4 KB and
  // gives up after a second.
  function paste(primary) {
    if (pasteProc.running) return
    pasteProc.command = ["bash", "-c", "timeout 1 wl-paste --no-newline --type text" + (primary ? " --primary" : "")
                         + " 2>/dev/null | head -c 4096"]
    pasteProc.running = true
  }

  Process {
    id: pasteProc
    stdout: StdioCollector { id: pasteOut; waitForEnd: true }
    onExited: {
      // One line, and no half character where head cut it off.
      var text = String(pasteOut.text || "").replace(/[\r\n\t]+/g, " ").replace(/[\x00-\x1f\x7f]/g, "").replace(/\ufffd$/, "")
      if (!text) return
      if (textInput.selectedText) textInput.remove(textInput.selectionStart, textInput.selectionEnd)
      textInput.insert(textInput.cursorPosition, text)
    }
  }

  Text {
    id: promptGlyph
    anchors.left: parent.left
    anchors.leftMargin: Style.space(4)
    anchors.verticalCenter: parent.verticalCenter
    text: "󰍉"
    color: field.bar.foreground
    opacity: 0.55
    font.family: field.bar.fontFamily
    font.pixelSize: Math.round(field.bar.inputFont * 1.05)
  }

  TextInput {
    id: textInput
    anchors.left: promptGlyph.right
    anchors.leftMargin: Style.spacing.md
    anchors.right: modeChip.visible ? modeChip.left : (helpHint.visible ? helpHint.left : parent.right)
    anchors.rightMargin: Style.spacing.md
    anchors.verticalCenter: parent.verticalCenter
    color: field.bar.foreground
    selectionColor: field.bar.selectedBackground
    selectedTextColor: field.bar.selectedText
    font.family: field.bar.fontFamily
    font.pixelSize: field.bar.inputFont
    clip: true
    focus: true
    onTextChanged: {
      if (field.bar.helpReturn && field.bar.helpReturn.text !== text) field.bar.helpReturn = null
      field.bar.selectedIndex = 0
      field.bar.recompute()
    }

    Text {
      anchors.fill: parent
      verticalAlignment: Text.AlignVCenter
      visible: !textInput.text
      text: "Search apps and windows, or type a sum"
      color: field.bar.foreground
      opacity: 0.4
      font: textInput.font
      elide: Text.ElideRight
    }

    // Middle-click pastes the primary selection, also through field.paste().
    MouseArea {
      anchors.fill: parent
      acceptedButtons: Qt.MiddleButton
      onPressed: function(mouse) {
        textInput.cursorPosition = textInput.positionAt(mouse.x, mouse.y)
        field.paste(true)
      }
    }

    Keys.priority: Keys.BeforeItem
    Keys.onPressed: function(event) {
      var bar = field.bar
      if (event.matches(StandardKey.Paste)) {
        field.paste(false); event.accepted = true
      } else if (bar.clipMode && field.clipKey(event)) {
        event.accepted = true
      } else if (event.key === Qt.Key_Escape) {
        if (bar.helpReturn) bar.returnToHelp()
        else if (bar.inHelpTopic) bar.helpBack()
        else if (textInput.text) textInput.text = ""
        else bar.dismiss()
        event.accepted = true
      } else if (event.key === Qt.Key_Down || (event.key === Qt.Key_N && event.modifiers & Qt.ControlModifier)) {
        bar.move(1); event.accepted = true
      } else if (event.key === Qt.Key_Up || (event.key === Qt.Key_P && event.modifiers & Qt.ControlModifier)) {
        bar.move(-1); event.accepted = true
      } else if (event.key === Qt.Key_Backspace && bar.inHelpTopic && !textInput.selectedText
                 && /^\s*\?[a-z0-9]+$/.test(textInput.text) && bar.showingHelp && !!bar.rows[0].helpTopic
                 && textInput.cursorPosition === textInput.text.length) {
        bar.helpBack(); event.accepted = true
      } else if (event.key === Qt.Key_Left && !(event.modifiers & (Qt.ShiftModifier | Qt.ControlModifier | Qt.AltModifier))
                 && (!!bar.helpReturn || (bar.helpPane && !!bar.helpInfo && bar.helpInfo.inTopic))) {
        if (bar.helpReturn) bar.returnToHelp()   // back, as Esc does; in a help search it still moves the cursor
        else bar.helpBack()
        event.accepted = true
      } else if (event.key === Qt.Key_Right && !(event.modifiers & (Qt.ShiftModifier | Qt.ControlModifier | Qt.AltModifier))
                 && bar.helpPane && !!bar.selectedRow && !!bar.selectedRow.topic
                 && !textInput.selectedText && textInput.cursorPosition === textInput.text.length) {
        bar.activate(bar.selectedIndex); event.accepted = true   // into the examples, on the right
      } else if (event.key === Qt.Key_Tab) {
        var row = bar.rows[bar.selectedIndex]
        if (row) bar.complete(row)
        event.accepted = true
      } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
        bar.activate(bar.selectedIndex); event.accepted = true
      } else if ((event.modifiers & Qt.AltModifier) && event.key >= Qt.Key_1 && event.key <= Qt.Key_9) {
        var quick = event.key - Qt.Key_1
        if (quick < Math.min(bar.quickKeys, bar.rows.length)) { bar.selectedIndex = quick; bar.activate(quick) }
        event.accepted = true
      }
    }
  }

  Rectangle {
    id: modeChip
    visible: !!field.bar.mode
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    implicitWidth: chipRow.implicitWidth + Style.space(16)
    implicitHeight: chipRow.implicitHeight + Style.space(8)
    width: implicitWidth
    height: implicitHeight
    radius: field.bar.cornerRadius > 0 ? height / 2 : 0
    color: field.bar.selectedBackground

    Row {
      id: chipRow
      anchors.centerIn: parent
      spacing: Style.space(6)

      Text {
        anchors.verticalCenter: parent.verticalCenter
        textFormat: Text.PlainText
        text: field.bar.mode ? (field.bar.mode.icon || "") : ""
        visible: text !== ""
        color: field.bar.selectedText
        font.family: field.bar.fontFamily
        font.pixelSize: Style.font.body
      }

      Text {
        anchors.verticalCenter: parent.verticalCenter
        textFormat: Text.PlainText
        text: field.bar.mode ? field.bar.mode.label : ""
        color: field.bar.selectedText
        font.family: field.bar.fontFamily
        font.pixelSize: Style.font.bodySmall
        font.bold: true
      }
    }
  }

  Row {
    id: helpHint
    visible: !field.bar.mode && !textInput.text
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    spacing: Style.space(6)

    Keycap { label: "?"; anchors.verticalCenter: parent.verticalCenter; foreground: field.bar.foreground; fontFamily: field.bar.fontFamily; rounded: field.bar.cornerRadius > 0 }
    Text {
      anchors.verticalCenter: parent.verticalCenter
      text: "for help"
      color: field.bar.foreground
      opacity: 0.45
      font.family: field.bar.fontFamily
      font.pixelSize: Style.font.caption
    }
  }
}
