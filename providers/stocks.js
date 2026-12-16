.pragma library

// Live stock quotes & 24h charts triggered by "$SYMBOL" (e.g. $goog, $aapl,
// $btc-usd, $brk.b, $asml.as). Leaves "$50" to the currency converter.

var TICKER_RE = /^\s*\$([A-Za-z][A-Za-z0-9.^=-]{0,15})\s*$/

function parseSymbol(query) {
  var m = TICKER_RE.exec(String(query || ""))
  return m ? m[1].toUpperCase() : ""
}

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

function quoteMatches(q, sym) {
  if (!q || !q.ok || !sym) return false
  return q.symbol === sym || q.symbol === sym.replace(/\./g, "-")
}

function match(query, ctx) {
  var sym = parseSymbol(query)
  if (!sym) return []

  if (ctx.requestStock) ctx.requestStock(sym, false)

  var q = ctx.stock
  if (!quoteMatches(q, sym)) {
    if (ctx.stockError) {
      return [{
        icon: "󰄪",
        title: "$" + sym + " — " + ctx.stockError,
        subtitle: "Press Enter to open on Yahoo Finance",
        copy: "",
        run: { kind: "open", target: "https://finance.yahoo.com/quote/" + encodeURIComponent(sym), label: "open" },
        group: "Stocks",
        score: 99
      }]
    }
    return [{
      icon: "󰄪",
      title: "Fetching $" + sym + "…",
      subtitle: "Live price, market and 24h chart",
      copy: "",
      group: "Stocks",
      score: 99
    }]
  }

  var pct = Number(q.changePct)
  var sign = pct >= 0 ? "+" : ""
  var priceStr = formatPrice(q.price, q.currencySymbol)
  var prevStr = formatPrice(q.prevClose, q.currencySymbol)
  var chgStr = formatSigned(q.change, q.currencySymbol)
  var copyText = q.symbol + " " + priceStr + " (" + sign + pct.toFixed(2)
    + "%, prev close " + prevStr + " · " + q.market + ")"

  return [
    {
      icon: "󰆏",
      title: "Copy " + q.symbol + " quote (" + priceStr + " · " + sign + pct.toFixed(2) + "%)",
      subtitle: chgStr + " vs yesterday's close (" + prevStr + ") · " + q.market + " · " + q.marketState,
      copy: copyText,
      actionLabel: "Copy",
      group: "Stocks",
      score: 100
    },
    {
      icon: "󰖟",
      title: "Open " + q.symbol + " on Yahoo Finance",
      subtitle: q.url,
      copy: "",
      run: { kind: "open", target: q.url, label: "open" },
      group: "Stocks",
      score: 98
    }
  ]
}

var provider = {
  id: "stocks",
  name: "Stocks",
  icon: "󰄪",
  mode: function(query) {
    if (parseSymbol(query) || /^\s*\$\s*$/.test(String(query || "")))
      return { label: "Stock", icon: "󰄪" }
    return null
  },
  help: [{
    id: "stocks",
    title: "Stocks",
    about: "Live price, 24h chart, market & change vs yesterday's close",
    icon: "󰄪",
    examples: [
      { q: "$goog", note: "Alphabet Inc. (NASDAQ) live price & 24h chart" },
      { q: "$aapl", note: "Apple Inc. (NASDAQ) live price & 24h chart" },
      { q: "$btc-usd", note: "Bitcoin 24/7 price & 24h chart" },
      { q: "$asml.as", note: "International markets (Euronext, LSE, etc.)" }
    ]
  }],
  match: match
}
