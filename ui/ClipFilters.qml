import QtQuick
import qs.Commons
import "../lib/Clip.js" as Clip

// Clipboard mode's kinds, under the search field: All, Text, Links… Tab goes
// through them, or click one.
Item {
  id: filters
  required property var bar
  height: chips.implicitHeight

  Row {
    id: chips
    spacing: Style.space(6)

    Repeater {
      model: Clip.FILTERS
      delegate: Rectangle {
        id: chip
        required property var modelData
        readonly property bool on: filters.bar.clipFilter === modelData.id
        width: label.implicitWidth + Style.space(18)
        height: label.implicitHeight + Style.space(8)
        radius: filters.bar.cornerRadius > 0 ? Style.space(4) : 0
        color: chip.on ? filters.bar.selectedBackground : "transparent"
        border.width: 1
        border.color: Util.alpha(chip.on ? filters.bar.selectedText : filters.bar.foreground, chip.on ? 0.4 : 0.15)

        Text {
          id: label
          anchors.centerIn: parent
          textFormat: Text.PlainText
          text: chip.modelData.label
          color: chip.on ? filters.bar.selectedText : filters.bar.foreground
          opacity: chip.on ? 1 : 0.7
          font.family: filters.bar.fontFamily
          font.pixelSize: Style.font.caption
        }

        MouseArea {
          anchors.fill: parent
          cursorShape: Qt.PointingHandCursor
          onClicked: {
            filters.bar.setClipFilter(chip.modelData.id)
            filters.bar.input.forceActiveFocus()
          }
        }
      }
    }
  }
}
