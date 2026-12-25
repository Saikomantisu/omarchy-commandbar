.pragma library

// Calculator. A tokenizer + recursive-descent parser — never eval().
//
//   expr    := term (("+" | "-") term)*          a + b% means a * (1 + b/100)
//   term    := unary (("*" | "/" | "mod" | "of" | implicit) unary)*
//   unary   := ("-" | "+") unary | power
//   power   := postfix ("^" unary)?              right-associative; -2^2 = -4
//   postfix := primary ("%" | "!")*
//   primary := number | constant | func "(" args ")" | "(" expr ")"

var CONSTANTS = { pi: Math.PI, "π": Math.PI, e: Math.E, tau: Math.PI * 2 }

var FUNCTIONS = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
  round: Math.round, floor: Math.floor, ceil: Math.ceil,
  log: function(x) { return Math.log(x) / Math.LN10 },
  ln: Math.log, log2: function(x) { return Math.log(x) / Math.LN2 },
  exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  min: Math.min, max: Math.max
}

function divideIntegerBy5(value) {
  var quotient = ""
  var remainder = 0
  for (var i = 0; i < value.length; i++) {
    var digit = remainder * 10 + value.charCodeAt(i) - 48
    var resultDigit = Math.floor(digit / 5)
    if (quotient || resultDigit) quotient += resultDigit
    remainder = digit % 5
  }
  return quotient || "0"
}

function isExactDecimal(value) {
  var parts = value.split("e")
  var mantissa = parts[0]
  var exponent = parts.length > 1 ? parseInt(parts[1], 10) : 0
  var point = mantissa.indexOf(".")
  var scale = (point < 0 ? 0 : mantissa.length - point - 1) - exponent
  var digits = mantissa.replace(".", "").replace(/^0+/, "")
  if (!digits) return true
  if (scale <= 0) return true
  while (scale > 0 && digits.length > 1 && digits.charAt(digits.length - 1) === "0") {
    digits = digits.slice(0, -1)
    scale--
  }
  if (scale <= 0) return true
  if (scale > digits.length) return false
  while (scale > 0) {
    if (digits.charAt(digits.length - 1) !== "5") return false
    digits = divideIntegerBy5(digits)
    scale--
  }
  return true
}

function exactIntegerDivision(a, b) {
  var maxSafeInteger = 9007199254740991
  if (Math.floor(a) !== a || Math.floor(b) !== b || Math.abs(a) > maxSafeInteger || Math.abs(b) > maxSafeInteger || b === 0) return null
  a = Math.abs(a)
  b = Math.abs(b)
  var x = a
  var y = b
  while (y) { var remainder = x % y; x = y; y = remainder }
  var denominator = b / x
  while (denominator % 2 === 0) denominator /= 2
  return denominator === 1
}

function tokenize(src) {
  var tokens = []
  var i = 0
  var parens = []   // true for a function-call paren, where "," separates args
  while (i < src.length) {
    var c = src[i]
    if (/\s/.test(c)) { i++; continue }

    if (/[0-9.]/.test(c)) {
      var num = ""
      while (i < src.length) {
        var ch = src[i]
        if (/[0-9.]/.test(ch)) { num += ch; i++; continue }
        if (ch === "_" && /[0-9]/.test(src[i + 1] || "")) { i++; continue }
        // "1,000" is a thousands separator unless we're inside min(…)/max(…).
        var inCall = parens.length > 0 && parens[parens.length - 1]
        if (ch === "," && !inCall && /^[0-9]{3}(?![0-9])/.test(src.slice(i + 1))) { i++; continue }
        if ((ch === "e" || ch === "E") && /^[+-]?[0-9]/.test(src.slice(i + 1))) {
          num += "e"; i++
          if (src[i] === "+" || src[i] === "-") { num += src[i]; i++ }
          continue
        }
        break
      }
      if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(num)) throw "bad number"
      tokens.push({ t: "num", v: parseFloat(num), inexact: !isExactDecimal(num) })
      continue
    }

    // "3x4" / "3 x 4": a lone x after an operand is multiplication, not a word.
    var prev = tokens[tokens.length - 1]
    if ((c === "x" || c === "X") && prev && (prev.t === "num" || prev.t === "const" || prev.t === ")")
        && !/[a-z]/i.test(src[i + 1] || "")) {
      tokens.push({ t: "op", v: "*" }); i++; continue
    }

    if (/[a-zπ]/i.test(c)) {
      var word = ""
      while (i < src.length && /[a-z0-9π]/i.test(src[i])) word += src[i++]
      word = word.toLowerCase()
      if (word === "mod" || word === "of") tokens.push({ t: "op", v: word })
      else if (FUNCTIONS[word]) tokens.push({ t: "fn", v: word })
      else if (CONSTANTS[word] !== undefined) tokens.push({ t: "const", v: word })
      else throw "unknown word"
      continue
    }

    if (c === "(") {
      parens.push(tokens.length > 0 && tokens[tokens.length - 1].t === "fn")
      tokens.push({ t: "(" }); i++; continue
    }
    if (c === ")") { parens.pop(); tokens.push({ t: ")" }); i++; continue }
    if (c === ",") { tokens.push({ t: "," }); i++; continue }

    var ops = { "+": "+", "-": "-", "−": "-", "*": "*", "×": "*", "/": "/", "÷": "/", "^": "^", "%": "%", "!": "!" }
    if (ops[c]) { tokens.push({ t: "op", v: ops[c] }); i++; if (c === "*" && src[i] === "*") { tokens[tokens.length - 1].v = "^"; i++ } continue }

    throw "unexpected character"
  }
  return tokens
}

function Parser(tokens) {
  this.tokens = tokens
  this.pos = 0
  this.sawOperation = false
}

Parser.prototype.noteValue = function(v, inexact) {
  return { v: v, inexact: !!inexact }
}
Parser.prototype.peek = function() { return this.tokens[this.pos] }
Parser.prototype.next = function() { return this.tokens[this.pos++] }
Parser.prototype.isOp = function(v) { var t = this.peek(); return !!t && t.t === "op" && t.v === v }

Parser.prototype.startsOperand = function(tok) {
  return !!tok && (tok.t === "num" || tok.t === "const" || tok.t === "fn" || tok.t === "(")
}

Parser.prototype.expr = function() {
  var left = this.term()
  while (this.isOp("+") || this.isOp("-")) {
    var op = this.next().v
    var right = this.term()
    this.sawOperation = true
    if (right.pct) {
      var factor = op === "+" ? 1 + right.v : 1 - right.v
      left = this.noteValue(left.v * factor, left.inexact || right.inexact)
    } else {
      left = this.noteValue(op === "+" ? left.v + right.v : left.v - right.v, left.inexact || right.inexact)
    }
  }
  return left
}

Parser.prototype.term = function() {
  var left = this.unary()
  while (true) {
    var tok = this.peek()
    var op = null
    if (tok && tok.t === "op" && (tok.v === "*" || tok.v === "/" || tok.v === "mod" || tok.v === "of")) op = this.next().v
    else if (this.startsOperand(tok)) op = "*"   // implicit: 2pi, 3(4+1)
    else break
    var right = this.unary()
    this.sawOperation = true
    if (op === "*" || op === "of") left = this.noteValue(left.v * right.v, left.inexact || right.inexact)
    else if (op === "/") {
      var quotient = left.v / right.v
      var exactDivision = exactIntegerDivision(left.v, right.v)
      var divisionInexact = Math.floor(quotient) !== quotient && exactDivision === false
      if (Math.floor(quotient) !== quotient && exactDivision === null && quotient * right.v !== left.v) divisionInexact = true
      left = this.noteValue(quotient, left.inexact || right.inexact || divisionInexact)
    }
    else left = this.noteValue(((left.v % right.v) + right.v) % right.v, left.inexact || right.inexact)
  }
  return left
}

Parser.prototype.unary = function() {
  if (this.isOp("-")) { this.next(); var v = this.unary(); return { v: -v.v, pct: v.pct, inexact: v.inexact } }
  if (this.isOp("+")) { this.next(); return this.unary() }
  return this.power()
}

Parser.prototype.power = function() {
  var base = this.postfix()
  if (this.isOp("^")) {
    this.next()
    var exp = this.unary()
    this.sawOperation = true
    var power = Math.pow(base.v, exp.v)
    var powerInexact = base.inexact || exp.inexact
    if (Math.floor(power) !== power && Math.floor(exp.v) !== exp.v && (power < 0 || Math.pow(power, 1 / exp.v) !== base.v)) powerInexact = true
    return this.noteValue(power, powerInexact)
  }
  return base
}

Parser.prototype.postfix = function() {
  var val = this.primary()
  while (true) {
    if (this.isOp("%")) {
      // "%" is a percentage unless an operand follows it, then it's modulo.
      var after = this.tokens[this.pos + 1]
      if (this.startsOperand(after)) {
        this.next()
        var rhs = this.power()
        this.sawOperation = true
        val = this.noteValue(((val.v % rhs.v) + rhs.v) % rhs.v, val.inexact || rhs.inexact)
        continue
      }
      this.next()
      this.sawOperation = true
      var percent = val.v / 100
      var exactPercent = exactIntegerDivision(val.v, 100)
      var percentInexact = val.inexact || (Math.floor(percent) !== percent && exactPercent === false)
      if (Math.floor(percent) !== percent && exactPercent === null && percent * 100 !== val.v) percentInexact = true
      val = this.noteValue(percent, percentInexact)
      val.pct = true
    } else if (this.isOp("!")) {
      this.next()
      this.sawOperation = true
      val = this.noteValue(factorial(val.v), val.inexact)
    } else {
      return val
    }
  }
}

Parser.prototype.primary = function() {
  var tok = this.next()
  if (!tok) throw "unexpected end"
  if (tok.t === "num") return this.noteValue(tok.v, tok.inexact)
  if (tok.t === "const") { this.sawOperation = true; return this.noteValue(CONSTANTS[tok.v], true) }
  if (tok.t === "(") {
    var inner = this.expr()
    if (!this.peek() || this.next().t !== ")") throw "missing )"
    return { v: inner.v, inexact: inner.inexact }
  }
  if (tok.t === "fn") {
    this.sawOperation = true
    var open = this.next()
    if (!open || open.t !== "(") throw "expected ("
    var parsedArgs = [this.expr()]
    while (this.peek() && this.peek().t === ",") { this.next(); parsedArgs.push(this.expr()) }
    if (!this.peek() || this.next().t !== ")") throw "missing )"
    var args = parsedArgs.map(function(arg) { return arg.v })
    var value = FUNCTIONS[tok.v].apply(null, args)
    var inexact = parsedArgs.some(function(arg) { return arg.inexact })
    if (tok.v === "floor" || tok.v === "ceil" || tok.v === "round") inexact = false
    else if (tok.v === "abs") inexact = parsedArgs[0].inexact
    else if (tok.v === "min" || tok.v === "max") {
      inexact = true
      for (var i = 0; i < parsedArgs.length; i++) {
        if (args[i] === value && !parsedArgs[i].inexact) { inexact = false; break }
      }
    } else if (tok.v === "sqrt") inexact = inexact || value * value !== args[0]
    else if (tok.v === "cbrt") inexact = inexact || value * value * value !== args[0]
    else if (Math.floor(value) !== value) inexact = true
    return this.noteValue(value, inexact)
  }
  throw "unexpected token"
}

function factorial(n) {
  if (n < 0 || n !== Math.floor(n) || n > 170) throw "bad factorial"
  var r = 1
  for (var i = 2; i <= n; i++) r *= i
  return r
}

// Returns { value, trivial } or null when the text isn't a complete expression.
// `trivial` is true for a bare number, which the calculator shouldn't echo back.
function evaluate(src) {
  var text = String(src || "").trim()
  if (!text) return null
  try {
    var tokens = tokenize(text)
    if (tokens.length === 0) return null
    var p = new Parser(tokens)
    var result = p.expr()
    if (p.pos !== tokens.length) return null
    if (typeof result.v !== "number" || isNaN(result.v)) return null
    return { value: result.v, trivial: !p.sawOperation, inexact: result.inexact }
  } catch (e) {
    return null
  }
}

function formatInteger(n) {
  var s = String(n)
  if (/e/.test(s)) return s
  var negative = s[0] === "-"
  if (negative) s = s.slice(1)
  s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return (negative ? "-" : "") + s
}

var provider = {
  id: "math",
  name: "Calculator",
  icon: "󰃬",
  commands: [
    { title: "Calculator", keywords: "calculate calc math maths sum arithmetic", text: "Sums, percentages, powers, sqrt, pi", complete: "12*8 + 15%", select: true }
  ],
  help: [
    { id: "calc", title: "Calculator", keywords: "calculate math maths sum arithmetic", about: "Sums, percentages, powers, sqrt and pi",
      examples: [{ q: "12*8 + 15%", title: "Add a percentage" },
                 { q: "sqrt(2) * pi", title: "Use functions and pi" },
                 { q: "15% of 200", title: "Take a percentage" },
                 { q: "5!", title: "Work out a factorial" }] }
  ],
  match: function(query, ctx) {
    var text = query.replace(/=\s*$/, "")
    var r = evaluate(text)
    if (!r || r.trivial) return []
    if (!isFinite(r.value)) {
      return [{ title: r.value > 0 ? "∞" : (r.value < 0 ? "-∞" : "undefined"), subtitle: "Calculator", score: 60, copy: String(r.value) }]
    }
    var precision = (ctx.settings && ctx.settings.precision) || 10
    var exactInteger = Math.floor(r.value) === r.value
    var resultPrecision = exactInteger && r.inexact ? 15 : precision
    var rounded = Number(r.value.toPrecision(resultPrecision))
    var preserveInteger = exactInteger && !r.inexact
    var value = preserveInteger ? r.value : rounded
    return [{
      title: Math.floor(value) === value && Math.abs(value) >= 1e15 ? formatInteger(value) : ctx.format(value),
      subtitle: "= " + text.trim(),
      score: 80,
      copy: ctx.plain(value)
    }]
  }
}
