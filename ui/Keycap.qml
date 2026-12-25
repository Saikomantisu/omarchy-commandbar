import QtQuick
import qs.Commons
import qs.Commons as Commons

// A key drawn as a small keycap, for the footer hints and the Alt+N shortcuts.
Rectangle {
  id: cap
  property string label: ""
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family
  property bool rounded: true
  property int fontSize: Style.font.caption
  implicitWidth: Math.max(implicitHeight, capText.implicitWidth + Style.space(10))
  implicitHeight: capText.implicitHeight + Style.space(4)
  radius: rounded ? Style.space(4) : 0
  color: Util.alpha(cap.foreground, 0.08)
  border.width: 1
  border.color: Util.alpha(cap.foreground, 0.18)

  Text {
    id: capText
    anchors.centerIn: parent
    textFormat: Text.PlainText
    text: cap.label
    color: cap.foreground
    opacity: 0.8
    font.family: cap.fontFamily
    font.pixelSize: cap.fontSize
    elide: Text.ElideRight
    width: Math.min(implicitWidth, cap.width - Style.space(10))
  }
}
