import QtQuick
import qs.Commons

// How much of a limit is left, as T3 Code draws it: a bar in the provider's
// colour, and a line where even spending would have left it.
Item {
  id: meter
  property var value: null          // { left, pace, color }: percent, percent or -1, "#rrggbb" or ""
  property color foreground: "white"
  property color background: "black"   // what the row is drawn on
  readonly property real share: value ? Math.max(0, Math.min(100, value.left)) : 0
  visible: !!value
  height: Style.space(14)

  Rectangle {
    anchors.verticalCenter: parent.verticalCenter
    width: parent.width
    height: Style.space(6)
    radius: height / 2
    color: Util.alpha(meter.foreground, 0.14)

    Rectangle {
      width: meter.share > 0 ? Math.max(parent.height, parent.width * meter.share / 100) : 0
      height: parent.height
      radius: parent.radius
      color: meter.value && meter.value.color ? meter.value.color : meter.foreground
    }
  }

  // A gap around the line, so it shows on a bar of its own colour.
  Rectangle {
    visible: line.visible
    anchors.centerIn: line
    width: line.width + Style.space(4)
    height: Style.space(6)
    color: meter.background
  }

  Rectangle {
    id: line
    visible: !!meter.value && meter.value.pace >= 0
    x: meter.value ? Math.max(0, Math.min(meter.width - width, meter.width * meter.value.pace / 100 - width / 2)) : 0
    width: Math.max(2, Style.space(2))
    height: parent.height
    radius: width / 2
    color: meter.foreground
  }
}
