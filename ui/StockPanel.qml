import Quickshell
import Quickshell.Io
import QtQuick
import qs.Commons

// Live stock quote header + interactive 24h price chart inside Command Bar.
Item {
  id: stockPanel

  required property var bar
  required property var stocks
  required property string symbol

  readonly property bool quoteMatches: Boolean(
    stocks.quote && stocks.quote.ok && symbol !== ""
    && (stocks.quote.symbol === symbol || stocks.quote.symbol === symbol.replace(/\./g, "-")))
  readonly property var quote: quoteMatches ? stocks.quote : null
  readonly property bool hasQuote: quote !== null
  readonly property var pts: (hasQuote && Array.isArray(quote.points)) ? quote.points : []

  property string themeGreen: ""
  property string themeRed: ""
  readonly property color upColor: themeGreen ? themeGreen : "#a6e3a1"
  readonly property color downColor: themeRed ? themeRed : String(Color.urgent)

  readonly property bool isUp: hasQuote ? Number(quote.change) >= 0 : true
  readonly property color trendColor: isUp ? upColor : downColor

  property int hoverIdx: -1
  readonly property var hoveredPoint: (hoverIdx >= 0 && hoverIdx < pts.length) ? pts[hoverIdx] : null
  readonly property real shownPrice: hoveredPoint ? Number(hoveredPoint[1]) : (hasQuote ? Number(quote.price) : 0)
  readonly property real shownChange: hasQuote ? (shownPrice - Number(quote.prevClose)) : 0
  readonly property real shownChangePct: (hasQuote && Number(quote.prevClose))
    ? (shownChange / Number(quote.prevClose) * 100.0) : 0
  readonly property bool shownUp: shownChange >= 0
  readonly property color shownTrendColor: shownUp ? upColor : downColor

  visible: hasQuote
  implicitHeight: hasQuote ? (col.implicitHeight + Style.space(8)) : 0
  height: visible ? implicitHeight : 0

  function formatPrice(value, currencySymbol) {
    var n = Number(value)
    if (!isFinite(n)) return "--"
    var sym = currencySymbol !== undefined ? String(currencySymbol) : "$"
    var abs = Math.abs(n)
    var decimals = abs >= 1 ? 2 : (abs >= 0.01 ? 4 : 6)
    var parts = abs.toFixed(decimals).split(".")
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    return (n < 0 ? "-" : "") + sym + parts.join(".")
  }

  function formatSigned(value, currencySymbol) {
    var n = Number(value)
    if (!isFinite(n)) return "--"
    return (n >= 0 ? "+" : "-") + formatPrice(Math.abs(n), currencySymbol)
  }

  FileView {
    id: themeColorsFile
    path: Quickshell.env("HOME") + "/.local/state/omarchy/current/theme/colors.toml"
    watchChanges: true
    printErrors: false
    onLoaded: {
      var raw = text()
      var g = /^\s*color2\s*=\s*"([^"]+)"/m.exec(raw) || /^\s*green\s*=\s*"([^"]+)"/m.exec(raw)
      var r = /^\s*color1\s*=\s*"([^"]+)"/m.exec(raw) || /^\s*red\s*=\s*"([^"]+)"/m.exec(raw)
      stockPanel.themeGreen = g ? g[1] : ""
      stockPanel.themeRed = r ? r[1] : ""
      chartCanvas.requestPaint()
    }
    onFileChanged: reload()
  }

  Connections {
    target: stockPanel.stocks
    function onUpdated() {
      stockPanel.hoverIdx = -1
      chartCanvas.requestPaint()
    }
  }

  onSymbolChanged: {
    hoverIdx = -1
    chartCanvas.requestPaint()
  }

  Column {
    id: col
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.leftMargin: Style.space(4)
    anchors.rightMargin: Style.space(4)
    spacing: Style.space(8)

    // Header: $SYMBOL + Name on left, Market · Session badge on right.
    Item {
      width: parent.width
      height: Math.max(titleRow.implicitHeight, marketBadge.implicitHeight)

      Row {
        id: titleRow
        anchors.left: parent.left
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(8)
        width: parent.width - marketBadge.width - Style.space(10)

        Text {
          id: symText
          text: stockPanel.hasQuote ? ("$" + stockPanel.quote.symbol) : ""
          textFormat: Text.PlainText
          color: stockPanel.bar.foreground
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Style.font.title
          font.bold: true
        }

        Text {
          anchors.baseline: symText.baseline
          width: Math.max(0, parent.width - symText.implicitWidth - Style.space(8))
          text: stockPanel.hasQuote ? stockPanel.quote.name : ""
          textFormat: Text.PlainText
          elide: Text.ElideRight
          color: stockPanel.bar.foreground
          opacity: 0.6
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Style.font.bodySmall
        }
      }

      Rectangle {
        id: marketBadge
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        implicitWidth: marketText.implicitWidth + Style.space(14)
        implicitHeight: marketText.implicitHeight + Style.space(6)
        radius: stockPanel.bar.cornerRadius > 0 ? implicitHeight / 2 : 0
        color: Qt.rgba(stockPanel.bar.foreground.r, stockPanel.bar.foreground.g, stockPanel.bar.foreground.b, 0.08)

        Text {
          id: marketText
          anchors.centerIn: parent
          text: stockPanel.hasQuote ? (stockPanel.quote.market + " \u00b7 " + stockPanel.quote.marketState) : ""
          textFormat: Text.PlainText
          color: stockPanel.bar.foreground
          opacity: 0.78
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Style.font.caption
        }
      }
    }

    // Price + % change vs yesterday's close + Prev close & 24h High/Low.
    Item {
      width: parent.width
      height: Math.max(priceRow.implicitHeight, statsCol.implicitHeight)

      Row {
        id: priceRow
        anchors.left: parent.left
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(10)

        Text {
          id: bigPrice
          text: stockPanel.hasQuote
            ? stockPanel.formatPrice(stockPanel.shownPrice, stockPanel.quote.currencySymbol)
            : ""
          textFormat: Text.PlainText
          color: stockPanel.bar.foreground
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Math.round(Style.font.heading * 1.4)
          font.bold: true
        }

        Rectangle {
          anchors.verticalCenter: bigPrice.verticalCenter
          implicitWidth: pctText.implicitWidth + Style.space(12)
          implicitHeight: pctText.implicitHeight + Style.space(6)
          radius: stockPanel.bar.cornerRadius > 0 ? Style.space(6) : 0
          color: Qt.rgba(stockPanel.shownTrendColor.r, stockPanel.shownTrendColor.g, stockPanel.shownTrendColor.b, 0.16)

          Text {
            id: pctText
            anchors.centerIn: parent
            text: stockPanel.hasQuote
              ? (stockPanel.formatSigned(stockPanel.shownChange, stockPanel.quote.currencySymbol)
                 + " (" + (stockPanel.shownUp ? "+" : "") + stockPanel.shownChangePct.toFixed(2) + "%)")
              : ""
            textFormat: Text.PlainText
            color: stockPanel.shownTrendColor
            font.family: stockPanel.bar.fontFamily
            font.pixelSize: Style.font.bodySmall
            font.bold: true
          }
        }
      }

      Column {
        id: statsCol
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(2)

        Text {
          anchors.right: parent.right
          text: stockPanel.hasQuote
            ? ("Prev close " + stockPanel.formatPrice(stockPanel.quote.prevClose, stockPanel.quote.currencySymbol))
            : ""
          textFormat: Text.PlainText
          color: stockPanel.bar.foreground
          opacity: 0.72
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Style.font.caption
        }

        Text {
          anchors.right: parent.right
          text: stockPanel.hasQuote
            ? ("24h H " + stockPanel.formatPrice(stockPanel.quote.high24h, stockPanel.quote.currencySymbol)
               + " \u00b7 L " + stockPanel.formatPrice(stockPanel.quote.low24h, stockPanel.quote.currencySymbol))
            : ""
          textFormat: Text.PlainText
          color: stockPanel.bar.foreground
          opacity: 0.5
          font.family: stockPanel.bar.fontFamily
          font.pixelSize: Style.font.caption
        }
      }
    }

    // 24h interactive price chart with dashed yesterday-close reference line.
    Item {
      id: chartContainer
      visible: stockPanel.pts.length >= 2
      width: parent.width
      height: Style.space(138)

      Canvas {
        id: chartCanvas
        anchors.fill: parent
        antialiasing: true
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()

        onPaint: {
          var ctx = getContext("2d")
          ctx.clearRect(0, 0, width, height)
          var pts = stockPanel.pts
          if (!stockPanel.hasQuote || pts.length < 2 || width < 20 || height < 20) return

          var prevClose = Number(stockPanel.quote.prevClose)
          var minP = Number(pts[0][1])
          var maxP = minP
          for (var i = 1; i < pts.length; i++) {
            var v = Number(pts[i][1])
            if (v < minP) minP = v
            if (v > maxP) maxP = v
          }
          if (isFinite(prevClose)) {
            if (prevClose < minP) minP = prevClose
            if (prevClose > maxP) maxP = prevClose
          }
          var span = maxP - minP
          if (span <= 0) span = Math.max(Math.abs(maxP) * 0.01, 0.01)

          var padTop = 10
          var padBot = 10
          var padL = 2
          var padR = 6
          var plotW = width - padL - padR
          var plotH = height - padTop - padBot

          function xAt(idx) {
            return padL + (idx / (pts.length - 1)) * plotW
          }
          function yAt(price) {
            return padTop + (1 - (price - minP) / span) * plotH
          }

          // Yesterday's closing price dashed reference line.
          if (isFinite(prevClose)) {
            var py = Math.round(yAt(prevClose)) + 0.5
            ctx.save()
            ctx.strokeStyle = Qt.rgba(stockPanel.bar.foreground.r, stockPanel.bar.foreground.g, stockPanel.bar.foreground.b, 0.28)
            ctx.lineWidth = 1
            if (typeof ctx.setLineDash === "function") ctx.setLineDash([4, 4])
            ctx.beginPath()
            ctx.moveTo(padL, py)
            ctx.lineTo(width - padR, py)
            ctx.stroke()
            ctx.restore()
          }

          var tc = stockPanel.trendColor

          // Gradient fill under the curve.
          var grad = ctx.createLinearGradient(0, padTop, 0, height - padBot)
          grad.addColorStop(0, Qt.rgba(tc.r, tc.g, tc.b, 0.26))
          grad.addColorStop(1, Qt.rgba(tc.r, tc.g, tc.b, 0.0))
          ctx.beginPath()
          ctx.moveTo(xAt(0), yAt(Number(pts[0][1])))
          for (var j = 1; j < pts.length; j++) {
            ctx.lineTo(xAt(j), yAt(Number(pts[j][1])))
          }
          ctx.lineTo(xAt(pts.length - 1), height - padBot)
          ctx.lineTo(xAt(0), height - padBot)
          ctx.closePath()
          ctx.fillStyle = grad
          ctx.fill()

          // Price line.
          ctx.beginPath()
          ctx.moveTo(xAt(0), yAt(Number(pts[0][1])))
          for (var k = 1; k < pts.length; k++) {
            ctx.lineTo(xAt(k), yAt(Number(pts[k][1])))
          }
          ctx.strokeStyle = tc
          ctx.lineWidth = 2
          ctx.lineJoin = "round"
          ctx.lineCap = "round"
          ctx.stroke()

          // Hover crosshair or latest dot.
          var activeIdx = stockPanel.hoverIdx >= 0 ? stockPanel.hoverIdx : (pts.length - 1)
          var ax = xAt(activeIdx)
          var ay = yAt(Number(pts[activeIdx][1]))
          if (stockPanel.hoverIdx >= 0) {
            ctx.save()
            ctx.strokeStyle = Qt.rgba(stockPanel.bar.foreground.r, stockPanel.bar.foreground.g, stockPanel.bar.foreground.b, 0.35)
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(Math.round(ax) + 0.5, padTop)
            ctx.lineTo(Math.round(ax) + 0.5, height - padBot)
            ctx.stroke()
            ctx.restore()
          }
          ctx.beginPath()
          ctx.arc(ax, ay, 4, 0, Math.PI * 2)
          ctx.fillStyle = tc
          ctx.fill()
        }
      }

      MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.CrossCursor
        onPositionChanged: function(mouse) {
          if (stockPanel.pts.length < 2) return
          var frac = Math.max(0, Math.min(1, mouse.x / Math.max(1, width)))
          var idx = Math.round(frac * (stockPanel.pts.length - 1))
          if (idx !== stockPanel.hoverIdx) {
            stockPanel.hoverIdx = idx
            chartCanvas.requestPaint()
          }
        }
        onExited: {
          if (stockPanel.hoverIdx !== -1) {
            stockPanel.hoverIdx = -1
            chartCanvas.requestPaint()
          }
        }
      }
    }

    // Time axis footer.
    Item {
      width: parent.width
      height: Style.space(16)

      Text {
        anchors.left: parent.left
        anchors.verticalCenter: parent.verticalCenter
        text: stockPanel.hasQuote ? stockPanel.quote.startLabel : ""
        textFormat: Text.PlainText
        color: stockPanel.bar.foreground
        opacity: 0.45
        font.family: stockPanel.bar.fontFamily
        font.pixelSize: Style.font.caption
      }

      Text {
        anchors.centerIn: parent
        text: stockPanel.hoveredPoint
          ? String(stockPanel.hoveredPoint[2])
          : (stockPanel.hasQuote ? (stockPanel.quote.spanLabel + " · vs prev close") : "")
        textFormat: Text.PlainText
        color: stockPanel.bar.foreground
        opacity: stockPanel.hoveredPoint ? 0.9 : 0.45
        font.family: stockPanel.bar.fontFamily
        font.pixelSize: Style.font.caption
      }

      Text {
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        text: stockPanel.hasQuote ? stockPanel.quote.updatedAt : ""
        textFormat: Text.PlainText
        color: stockPanel.bar.foreground
        opacity: 0.45
        font.family: stockPanel.bar.fontFamily
        font.pixelSize: Style.font.caption
      }
    }

    Rectangle {
      width: parent.width
      height: 1
      color: stockPanel.bar.foreground
      opacity: 0.1
    }
  }
}
