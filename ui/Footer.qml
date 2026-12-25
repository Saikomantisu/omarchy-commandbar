import QtQuick
import qs.Commons
import "../lib/Clip.js" as Clip

// Under the results: the selected row's group on the left, and on the right
// the keys that act on it (Esc to go back, Tab to fill in, Enter).
Item {
  id: footer
  required property var bar
  readonly property var row: bar.selectedRow
  readonly property bool canComplete: bar.canComplete(row)

  readonly property bool canGoBack: bar.inHelpTopic || !!bar.helpReturn

  // The row's group, or in the help panes, the side the arrow keys are on.
  function about(row) {
    if (!row) return ""
    if (!row.help) return row.group || row.providerName || ""
    if (!bar.helpPane || !bar.helpInfo) return "Help"
    return bar.helpInfo.inTopic ? "↑↓ Examples" : "↑↓ Topics"
  }

  function clipHints(clip) {
    var second = Clip.secondary(clip)
    var out = [{ label: "Kind", key: "Tab" }]
    if (clip.pinned || clip.kind !== "image") out.push({ label: clip.pinned ? "Unpin" : "Pin", key: "Alt+P" })
    if (second) out.push({ label: second.label, key: "Alt+↵" })
    out.push({ label: "Copy", key: "Ctrl+↵" })
    return out
  }

  height: bar.footerHeight

  Rectangle {
    anchors.top: parent.top
    width: parent.width
    height: 1
    color: footer.bar.foreground
    opacity: 0.1
  }

  Row {
    anchors.left: parent.left
    anchors.leftMargin: Style.space(4)
    anchors.verticalCenter: parent.verticalCenter
    anchors.verticalCenterOffset: 1
    spacing: Style.space(6)

    Text {
      anchors.verticalCenter: parent.verticalCenter
      textFormat: Text.PlainText
      text: footer.about(footer.row)
      color: footer.bar.foreground
      opacity: 0.65
      font.family: footer.bar.fontFamily
      font.pixelSize: Style.font.caption
    }
  }

  Row {
    anchors.right: parent.right
    anchors.rightMargin: Style.space(4)
    anchors.verticalCenter: parent.verticalCenter
    anchors.verticalCenterOffset: 1
    spacing: Style.space(6)

    Text {
      visible: footer.canGoBack
      anchors.verticalCenter: parent.verticalCenter
      text: "Back"
      color: footer.bar.foreground
      opacity: 0.65
      font.family: footer.bar.fontFamily
      font.pixelSize: Style.font.caption
    }
    Keycap { visible: footer.canGoBack; label: "Esc"; anchors.verticalCenter: parent.verticalCenter; foreground: footer.bar.foreground; fontFamily: footer.bar.fontFamily; rounded: footer.bar.cornerRadius > 0 }
    Item { visible: footer.canGoBack; width: Style.space(8); height: 1 }

    Text {
      visible: footer.canComplete
      anchors.verticalCenter: parent.verticalCenter
      text: "Fill in"
      color: footer.bar.foreground
      opacity: 0.65
      font.family: footer.bar.fontFamily
      font.pixelSize: Style.font.caption
    }
    Keycap { visible: footer.canComplete; label: "Tab"; anchors.verticalCenter: parent.verticalCenter; foreground: footer.bar.foreground; fontFamily: footer.bar.fontFamily; rounded: footer.bar.cornerRadius > 0 }

    Item { visible: footer.canComplete; width: Style.space(8); height: 1 }

    // Clipboard mode: what the other keys do to the selected entry.
    Repeater {
      model: footer.bar.selectedClip ? footer.clipHints(footer.bar.selectedClip) : []
      delegate: Row {
        id: hint
        required property var modelData
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(6)

        Text {
          anchors.verticalCenter: parent.verticalCenter
          textFormat: Text.PlainText
          text: hint.modelData.label
          color: footer.bar.foreground
          opacity: 0.65
          font.family: footer.bar.fontFamily
          font.pixelSize: Style.font.caption
        }
        Keycap { label: hint.modelData.key; anchors.verticalCenter: parent.verticalCenter; foreground: footer.bar.foreground; fontFamily: footer.bar.fontFamily; rounded: footer.bar.cornerRadius > 0 }
        Item { width: Style.space(8); height: 1 }
      }
    }

    Text {
      id: primary
      visible: text !== ""
      anchors.verticalCenter: parent.verticalCenter
      textFormat: Text.PlainText
      text: footer.bar.actionLabel(footer.row)
      color: footer.bar.foreground
      opacity: 0.85
      font.family: footer.bar.fontFamily
      font.pixelSize: Style.font.caption
      font.bold: true
    }
    Keycap { visible: primary.text !== ""; label: "↵"; anchors.verticalCenter: parent.verticalCenter; foreground: footer.bar.foreground; fontFamily: footer.bar.fontFamily; rounded: footer.bar.cornerRadius > 0 }
  }
}
