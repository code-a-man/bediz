// Resolve CSS math in filter arguments. Preserve dimensions until the caller
// validates the final type, including the distinction between 0 and 0px.
type Value = { n: number; type: string }
const scalar = (n: number) => ({ n, type: 'number' })
const angle = (rad: number) => ({ n: (rad * 180) / Math.PI, type: 'angle' })
const constants = new Map([
  ['pi', Math.PI],
  ['e', Math.E],
  ['infinity', Infinity],
  ['-infinity', -Infinity],
  ['nan', NaN],
])
const strategies = new Map([
  ['nearest', Math.round],
  ['up', Math.ceil],
  ['down', Math.floor],
  ['to-zero', Math.trunc],
])

function apply(name: string, args: Value[], strategy: (v: number) => number) {
  const { type, n: a } = args[0]
  const b = args[1]?.n
  const count = args.length
  if (count === 1) {
    if (name === 'calc') return args[0]
    if (name === 'abs') return { type, n: Math.abs(a) }
    if (name === 'sign') return scalar(Math.sign(a))
    if (type === 'number') {
      if (name === 'sqrt') return scalar(Math.sqrt(a))
      if (name === 'exp') return scalar(Math.exp(a))
      if (name === 'log') return scalar(Math.log(a))
      if (name === 'asin') return angle(Math.asin(a))
      if (name === 'acos') return angle(Math.acos(a))
      if (name === 'atan') return angle(Math.atan(a))
      if (name === 'round') return scalar(strategy(a))
    }
    if (type === 'number' || type === 'angle') {
      const r = type === 'number' ? a : (a * Math.PI) / 180
      if (name === 'sin') return scalar(Math.sin(r))
      if (name === 'cos') return scalar(Math.cos(r))
      if (name === 'tan') return scalar(Math.tan(r))
    }
  }
  if (args.some((v) => v.type !== type)) return
  if (count === 2) {
    if (name === 'atan2') return angle(Math.atan2(a, b))
    if (name === 'pow' && type === 'number') return scalar(a ** b)
    if (name === 'log' && type === 'number') return scalar(Math.log(a) / Math.log(b))
    if (name === 'mod') return { type, n: a - b * Math.floor(a / b) }
    if (name === 'rem') return { type, n: a % b }
    if (name === 'round') return { type, n: strategy(a / b) * b }
  }
  if (name === 'clamp' && count === 3) return { type, n: Math.max(a, Math.min(b, args[2].n)) }
  if (name === 'min' || name === 'max' || name === 'hypot')
    return { type, n: Math[name](...args.map((v) => v.n)) }
}

export function calculation(text: string, literal: (s: string) => Value | undefined) {
  const token =
    /[+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?(?:%|[a-z]+)?|-?[a-z][a-z0-9-]*|[*/(),]|(?<=\s)[+-](?=\s)/y
  let i = 0
  function space() {
    while (i < text.length && /\s/.test(text[i])) i++
  }
  function take(c: string) {
    space()
    if (text[i] !== c) return false
    i++
    return true
  }
  function atom(depth: number): Value | undefined {
    if (depth > 48) return
    space()
    token.lastIndex = i
    const word = token.exec(text)?.[0]
    if (!word) return
    i = token.lastIndex
    if (word === '(') {
      const v = expression(depth + 1)
      if (take(')')) return v
      return
    }
    const constant = constants.get(word)
    if (constant !== undefined) return scalar(constant)
    if (!text.startsWith('(', i)) return literal(word)
    i++
    let strategy = Math.round
    if (word === 'round') {
      space()
      token.lastIndex = i
      const method = strategies.get(token.exec(text)?.[0] ?? '')
      if (method) {
        i = token.lastIndex
        if (!take(',')) return
        strategy = method
      }
    }
    const args: Value[] = []
    do {
      const v = expression(depth + 1)
      if (!v || args.length >= 1024) return
      args.push(v)
    } while (take(','))
    if (take(')')) return apply(word, args, strategy)
  }
  function expression(depth: number, product = false): Value | undefined {
    let v = product ? atom(depth) : expression(depth, true)
    if (!v) return
    for (;;) {
      space()
      const op = text[i]
      if (product ? op !== '*' && op !== '/' : op !== '+' && op !== '-') return v
      if (!product && (!/\s/.test(text[i - 1]) || !/\s/.test(text[i + 1]))) return
      i++
      const rhs = product ? atom(depth) : expression(depth, true)
      if (!rhs) return
      if (op === '*') {
        if (v.type !== 'number' && rhs.type !== 'number') return
        v = { type: v.type === 'number' ? rhs.type : v.type, n: v.n * rhs.n }
      } else if (op === '/') {
        if (rhs.type !== 'number' && v.type !== rhs.type) return
        v = { type: rhs.type === 'number' ? v.type : 'number', n: v.n / rhs.n }
      } else {
        if (v.type !== rhs.type) return
        v = { type: v.type, n: op === '+' ? v.n + rhs.n : v.n - rhs.n }
      }
    }
  }
  if (!/^[a-z][a-z0-9-]*\(/.test(text)) return
  const result = atom(0)
  return i === text.length ? result : undefined
}
