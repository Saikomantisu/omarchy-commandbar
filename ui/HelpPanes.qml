import QtQuick
import qs.Commons

// The "?" help, side by side: topics on the left, and the selected topic's
// examples on the right with what they answer now. "?" moves through the
// topics, "?units" through that topic's examples; the search field's text is
// all that decides which side the arrow keys are on.
Item {
  id: panes
  required property var bar
  property var topics: []
  // From Engine.helpPanes: { index, inTopic, title, about, examples }
  property var info: null
  readonly property int topicIndex: panes.info ? panes.info.index : -1
  readonly property bool inTopic: !!panes.info && panes.info.inTopic
  readonly property int exampleIndex: panes.inTopic ? bar.selectedIndex : -1
  readonly property int rowRadius: bar.cornerRadius > 0 ? Style.space(8) : 0   // as ui/ResultRow.qml

  // Once the lists have their new rows.
  function showSelected() {
    if (panes.topicIndex >= 0) topicList.positionViewAtIndex(panes.topicIndex, ListView.Contain)
    if (panes.exampleIndex >= 0) exampleList.positionViewAtIndex(panes.exampleIndex, ListView.Contain)
  }
  onTopicsChanged: Qt.callLater(panes.showSelected)
  onInfoChanged: Qt.callLater(panes.showSelected)
  onExampleIndexChanged: Qt.callLater(panes.showSelected)

  // ---------- topics ----------
  ListView {
    id: topicList
    width: Math.round(parent.width * 0.4)
    height: parent.height
    model: panes.topics
    clip: true
    boundsBehavior: Flickable.StopAtBounds

    delegate: Rectangle {
      id: topic
      required property int index
      required property var modelData
      readonly property bool selected: index === panes.topicIndex
      readonly property color ink: selected && !panes.inTopic ? panes.bar.selectedText : panes.bar.foreground
      width: topicList.width - Style.spacing.md
      height: panes.bar.rowHeight
      radius: panes.rowRadius
      // Quieter while the arrow keys are on the examples.
      color: !selected ? "transparent" : panes.inTopic ? Util.alpha(panes.bar.selectedBackground, panes.bar.selectedBackground.a * 0.5) : panes.bar.selectedBackground

      IconTile {
        id: tile
        anchors.left: parent.left
        anchors.leftMargin: Style.spacing.md
        anchors.verticalCenter: parent.verticalCenter
        glyph: topic.modelData.icon
        selected: topic.selected && !panes.inTopic
        size: panes.bar.tileSize
        radius: panes.bar.tileRadius
        foreground: panes.bar.foreground
        selectedText: panes.bar.selectedText
        fontFamily: panes.bar.fontFamily
      }

      Text {
        anchors.left: tile.right
        anchors.leftMargin: Style.spacing.md
        anchors.right: parent.right
        anchors.rightMargin: Style.spacing.md
        anchors.verticalCenter: parent.verticalCenter
        textFormat: Text.PlainText
        text: topic.modelData.title
        color: topic.ink
        elide: Text.ElideRight
        font.family: panes.bar.fontFamily
        font.pixelSize: Style.font.subtitle
      }

      // A click, not a hover: the pointer crosses other topics on its way to
      // the examples.
      MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: {
          panes.bar.input.forceActiveFocus()   // first: this row may be gone after
          panes.bar.showTopic(topic.modelData.topic)
        }
      }
    }
  }

  // How far down the topics are, when they don't all fit.
  Rectangle {
    visible: topicList.contentHeight > topicList.height + 1
    anchors.right: topicList.right
    y: topicList.visibleArea.yPosition * topicList.height
    width: Style.space(2)
    height: topicList.visibleArea.heightRatio * topicList.height
    radius: width / 2
    color: panes.bar.foreground
    opacity: 0.25
  }

  // ---------- nothing matched ----------
  Column {
    visible: !panes.info
    anchors.verticalCenter: parent.verticalCenter
    width: parent.width
    spacing: Style.space(4)

    Text {
      width: parent.width
      horizontalAlignment: Text.AlignHCenter
      textFormat: Text.PlainText
      text: panes.bar.selectedRow ? panes.bar.selectedRow.title : ""
      color: panes.bar.foreground
      opacity: 0.8
      elide: Text.ElideMiddle
      font.family: panes.bar.fontFamily
      font.pixelSize: Style.font.subtitle
    }

    Text {
      width: parent.width
      horizontalAlignment: Text.AlignHCenter
      textFormat: Text.PlainText
      text: panes.bar.selectedRow ? panes.bar.selectedRow.subtitle : ""
      color: panes.bar.foreground
      opacity: 0.65
      font.family: panes.bar.fontFamily
      font.pixelSize: Style.font.bodySmall
    }
  }

  Rectangle {
    visible: !!panes.info
    anchors.left: topicList.right
    width: 1
    height: parent.height
    color: panes.bar.foreground
    opacity: 0.1
  }

  // ---------- the topic's examples ----------
  Item {
    anchors.left: topicList.right
    anchors.leftMargin: Style.spacing.md
    anchors.right: parent.right
    height: parent.height
    visible: !!panes.info

    Column {
      id: heading
      anchors.top: parent.top
      anchors.topMargin: Style.spacing.md
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.leftMargin: Style.spacing.md
      anchors.rightMargin: Style.spacing.md
      spacing: Style.space(4)

      Text {
        width: parent.width
        textFormat: Text.PlainText
        text: panes.info ? panes.info.title : ""
        color: panes.bar.foreground
        elide: Text.ElideRight
        font.family: panes.bar.fontFamily
        font.pixelSize: Style.font.subtitle
        font.bold: true
      }

      Text {
        width: parent.width
        visible: text !== ""
        textFormat: Text.PlainText
        text: panes.info ? panes.info.about : ""
        wrapMode: Text.WordWrap
        color: panes.bar.foreground
        opacity: 0.65
        font.family: panes.bar.fontFamily
        font.pixelSize: Style.font.bodySmall
        lineHeight: 1.2
      }
    }

    ListView {
      id: exampleList
      anchors.top: heading.bottom
      anchors.topMargin: Style.spacing.md
      anchors.bottom: parent.bottom
      anchors.left: parent.left
      anchors.right: parent.right
      model: panes.info ? panes.info.examples : []
      clip: true
      boundsBehavior: Flickable.StopAtBounds

      delegate: Rectangle {
        id: example
        required property int index
        required property var modelData
        readonly property bool selected: index === panes.exampleIndex
        readonly property color ink: selected ? panes.bar.selectedText : panes.bar.foreground
        width: exampleList.width
        height: panes.bar.rowHeight
        radius: panes.rowRadius
        color: selected ? panes.bar.selectedBackground : !panes.inTopic && pointer.containsMouse ? Util.alpha(panes.bar.foreground, 0.05) : "transparent"

        IconTile {
          id: exampleTile
          anchors.left: parent.left
          anchors.leftMargin: Style.spacing.md
          anchors.verticalCenter: parent.verticalCenter
          glyph: example.modelData.icon
          selected: example.selected
          size: panes.bar.tileSize
          radius: panes.bar.tileRadius
          foreground: panes.bar.foreground
          selectedText: panes.bar.selectedText
          fontFamily: panes.bar.fontFamily
        }

        Column {
          anchors.left: exampleTile.right
          anchors.leftMargin: Style.spacing.md
          anchors.right: typed.visible ? typed.left : parent.right
          anchors.rightMargin: Style.spacing.md
          anchors.verticalCenter: parent.verticalCenter
          spacing: Style.space(2)

          Text {
            width: parent.width
            textFormat: Text.PlainText
            text: example.modelData.name || example.modelData.title
            color: example.ink
            elide: Text.ElideRight
            font.family: panes.bar.fontFamily
            font.pixelSize: Style.font.subtitle
          }

          Text {
            width: parent.width
            visible: text !== ""
            textFormat: Text.PlainText
            text: example.modelData.detail
            color: example.ink
            opacity: example.selected ? 0.9 : 0.65
            elide: Text.ElideRight
            font.family: panes.bar.fontFamily
            font.pixelSize: Style.font.bodySmall
          }
        }

        // What to type, where a normal result has its Alt+N.
        Keycap {
          id: typed
          visible: example.modelData.name !== ""
          anchors.right: parent.right
          anchors.rightMargin: Style.spacing.md
          anchors.verticalCenter: parent.verticalCenter
          width: Math.min(implicitWidth, Math.round(example.width * 0.45))
          label: example.modelData.title
          fontSize: Style.font.bodySmall
          foreground: example.ink
          fontFamily: panes.bar.fontFamily
          rounded: panes.bar.cornerRadius > 0
        }

        MouseArea {
          id: pointer
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onPositionChanged: function(mouse) {
            if (panes.bar.pointerMoved(mapToItem(null, mouse.x, mouse.y)) && panes.inTopic) panes.bar.selectedIndex = example.index
          }
          onClicked: {
            panes.bar.input.forceActiveFocus()   // first: this row may be gone after
            panes.bar.complete(example.modelData)
          }
        }
      }
    }
  }
}
