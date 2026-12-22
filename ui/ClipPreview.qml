import QtQuick
import qs.Commons
import "../lib/Clip.js" as Clip

// The selected clipboard entry, beside the list: its text, picture, colour,
// address or files, and a few details under it. Only one entry is ever shown,
// and moving on lets go of it.
//
// Everything here is untrusted. Text is plain text, never markup. A picture is
// loaded only from the path the helper gave, which it does only for real
// images in Omarchy's own folder and under its size limits.
Item {
  id: pane
  required property var bar
  property var entry: null
  property var preview: null       // { text, cut, json } once the helper has read it
  readonly property string kind: pane.entry ? pane.entry.kind : ""
  readonly property bool textual: pane.kind === "text" || pane.kind === "code"
  readonly property string body: !pane.textual ? "" : pane.preview ? pane.preview.text : pane.entry.text
  readonly property bool cut: pane.textual && (pane.preview ? pane.preview.cut : !pane.entry.complete)
  readonly property var details: pane.entry ? Clip.details(pane.entry) : []

  onEntryChanged: flick.contentY = 0

  function scroll(pages) {
    var max = Math.max(0, flick.contentHeight - flick.height)
    flick.contentY = Math.max(0, Math.min(max, flick.contentY + pages * flick.height * 0.8))
  }

  Rectangle {
    width: 1
    height: parent.height
    color: pane.bar.foreground
    opacity: 0.1
  }

  Item {
    anchors.fill: parent
    anchors.leftMargin: Style.spacing.xxl
    visible: !!pane.entry

    Rectangle {
      id: box
      anchors.top: parent.top
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.bottom: info.top
      anchors.bottomMargin: Style.spacing.xxl
      radius: pane.bar.cornerRadius > 0 ? Style.space(6) : 0
      color: pane.entry && pane.entry.swatch ? pane.entry.swatch : Util.alpha(pane.bar.foreground, 0.04)
      border.width: 1
      border.color: Util.alpha(pane.bar.foreground, 0.12)
      clip: true

      // ---------- text and code ----------
      Flickable {
        id: flick
        visible: pane.textual
        anchors.fill: parent
        anchors.margins: Style.spacing.xxl
        contentWidth: width
        contentHeight: bodyText.implicitHeight
        boundsBehavior: Flickable.StopAtBounds
        clip: true

        Text {
          id: bodyText
          width: flick.width
          textFormat: Text.PlainText
          text: pane.body
          wrapMode: Text.WrapAtWordBoundaryOrAnywhere
          color: pane.bar.foreground
          font.family: pane.bar.fontFamily
          font.pixelSize: Style.font.bodySmall
          lineHeight: 1.25
        }
      }

      // ---------- picture ----------
      Image {
        id: picture
        visible: pane.kind === "image" && status !== Image.Error
        anchors.fill: parent
        anchors.margins: Style.spacing.xxl
        source: pane.kind === "image" && pane.entry.path ? "file://" + encodeURI(pane.entry.path).replace(/#/g, "%23").replace(/\?/g, "%3F") : ""
        sourceSize.width: 1024
        sourceSize.height: 1024
        // Small pictures at their own size, bigger ones shrunk to fit.
        fillMode: pane.entry && pane.entry.width <= width && pane.entry.height <= height ? Image.Pad : Image.PreserveAspectFit
        asynchronous: true
        cache: false
        smooth: true
      }

      // ---------- link, files, or a picture that can't be shown ----------
      Column {
        visible: pane.kind === "link" || pane.kind === "file" || (pane.kind === "image" && !picture.visible) || (pane.kind === "image" && !pane.entry.path)
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.margins: Style.spacing.xxl
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.spacing.md

        Text {
          width: parent.width
          horizontalAlignment: Text.AlignHCenter
          textFormat: Text.PlainText
          text: pane.entry ? pane.entry.icon : ""
          color: pane.bar.selectedText
          font.family: pane.bar.fontFamily
          font.pixelSize: Style.font.displayLarge
        }

        Text {
          width: parent.width
          horizontalAlignment: Text.AlignHCenter
          textFormat: Text.PlainText
          text: !pane.entry ? "" : pane.kind === "link" ? pane.entry.link : pane.kind === "file" ? pane.entry.paths.join("\n") : "No preview for this image"
          wrapMode: Text.WrapAtWordBoundaryOrAnywhere
          maximumLineCount: 10
          elide: Text.ElideRight
          color: pane.bar.foreground
          font.family: pane.bar.fontFamily
          font.pixelSize: Style.font.bodySmall
          lineHeight: 1.25
        }
      }
    }

    Column {
      id: info
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Style.space(4)
      spacing: Style.space(4)

      Text {
        width: parent.width
        visible: pane.cut
        textFormat: Text.PlainText
        text: "Only the start is shown. Pasting gives all of it."
        color: pane.bar.foreground
        opacity: 0.5
        font.family: pane.bar.fontFamily
        font.pixelSize: Style.font.caption
      }

      Repeater {
        model: pane.details
        delegate: Row {
          id: detail
          required property var modelData
          width: info.width
          spacing: Style.spacing.md

          Text {
            width: Style.space(64)
            textFormat: Text.PlainText
            text: detail.modelData.label
            color: detail.modelData.warn ? pane.bar.selectedText : pane.bar.foreground
            opacity: detail.modelData.warn ? 1 : 0.5
            font.family: pane.bar.fontFamily
            font.pixelSize: Style.font.caption
          }

          Text {
            width: parent.width - Style.space(64) - parent.spacing
            textFormat: Text.PlainText
            text: detail.modelData.value
            color: detail.modelData.warn ? pane.bar.selectedText : pane.bar.foreground
            opacity: detail.modelData.warn ? 1 : 0.85
            elide: Text.ElideMiddle
            font.family: pane.bar.fontFamily
            font.pixelSize: Style.font.caption
          }
        }
      }
    }
  }
}
