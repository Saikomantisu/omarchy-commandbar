import QtQuick
import qs.Commons

// A T3 Code thread's status as T3 shows it: a coloured dot and label.
Row {
  id: status
  required property var bar
  property var value: null          // { label, tone }
  property bool selected: false
  // T3's own colours on a dark background, and a shade darker than T3's on a
  // light one, where small text needs it to be readable.
  readonly property bool dark: bar.background.hslLightness < 0.5
  readonly property var tones: dark
    ? { working: "#7dd3fc", input: "#a5b4fc", failed: "#fca5a5", completed: "#6ee7b7" }
    : { working: "#0369a1", input: "#4f46e5", failed: "#b91c1c", completed: "#047857" }
  readonly property color tone: (value && tones[value.tone]) || Util.alpha(bar.foreground, 0.5)

  visible: !!value
  spacing: Style.space(5)

  Rectangle {
    anchors.verticalCenter: parent.verticalCenter
    width: Style.space(6)
    height: width
    radius: width / 2
    color: status.tone
  }

  Text {
    textFormat: Text.PlainText
    text: status.value ? status.value.label : ""
    // The theme picks the selected row's background, so its text colour is
    // the one sure to be readable there. The dot keeps the status colour.
    color: status.selected ? status.bar.selectedText : status.tone
    font.family: status.bar.fontFamily
    font.pixelSize: Style.font.bodySmall
  }
}
