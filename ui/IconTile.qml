import QtQuick
import qs.Commons
import qs.Commons as Commons

// A row's icon: the app's own image, a copied colour, or a provider's logo or a
// font glyph on a soft tile.
Rectangle {
  id: tileRoot
  property string glyph: ""
  property url imageSource: ""
  property url logoSource: ""       // drawn like a glyph, on the tile
  property string swatch: ""        // "#rrggbb"
  property bool selected: false
  property real size: Style.space(30)
  property color foreground: Commons.Color.foreground
  property color selectedText: Commons.Color.foreground
  property string fontFamily: Style.font.family
  readonly property bool letters: /^[A-Za-z0-9]{2}$/.test(glyph)      // "T3", not an icon
  readonly property bool hasLogo: String(logoSource) !== ""
  readonly property bool hasImage: String(imageSource) !== ""
  width: size
  height: size
  color: hasImage ? "transparent" : swatch ? swatch : Util.alpha(selected ? selectedText : foreground, selected ? 0.16 : 0.07)

  border.width: swatch ? 1 : 0
  border.color: Util.alpha(foreground, 0.25)

  Image {
    visible: tileRoot.hasImage
    anchors.fill: parent
    sourceSize.width: width * 2
    sourceSize.height: height * 2
    fillMode: Image.PreserveAspectFit
    asynchronous: true
    smooth: true
    source: tileRoot.imageSource
  }

  Image {
    visible: tileRoot.hasLogo
    anchors.centerIn: parent
    width: 2 * Math.round(tileRoot.size * 0.28)      // even, so it can sit in the middle
    height: width
    sourceSize.width: width * 2
    sourceSize.height: height * 2
    fillMode: Image.PreserveAspectFit
    smooth: true
    source: tileRoot.logoSource
  }

  Text {
    visible: !tileRoot.hasLogo && !tileRoot.hasImage && !tileRoot.swatch
    anchors.centerIn: parent
    textFormat: Text.PlainText
    text: tileRoot.glyph
    color: tileRoot.selected ? tileRoot.selectedText : tileRoot.foreground
    opacity: tileRoot.selected ? 1 : 0.8
    font.family: tileRoot.fontFamily
    font.pixelSize: Math.round(tileRoot.size * (tileRoot.letters ? 0.44 : 0.56))
    font.bold: tileRoot.letters
  }
}
