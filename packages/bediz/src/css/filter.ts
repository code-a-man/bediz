import { type FontStyle, fontUnits } from '../text/fonts.js'
import { factor } from '../text/spacing.js'
import { color } from './color.js'
import { calculation } from './math.js'

const amounts = ['brightness', 'contrast', 'saturate', 'opacity', 'grayscale', 'sepia', 'invert']
const angles = new Map([
  ['deg', 1],
  ['turn', 360],
  ['grad', 0.9],
  ['rad', 180 / Math.PI],
])
const dimension = /^([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?$/
type Step = { name: string; args: number[] }

function number(text: string, font: FontStyle) {
  const m = dimension.exec(text)
  if (!m) return
  const n = Number(m[1])
  const unit = m[2]
  if (!unit) return { n, type: 'number' }
  if (unit === '%') return { n: n / 100, type: '%' }
  const deg = angles.get(unit)
  if (deg !== undefined) return { n: n * deg, type: 'angle' }
  if ((unit === 'ic' || unit === 'ric') && fontUnits(font)?.ic === undefined)
    return { n: n * 16, type: 'length' }
  if ((unit === 'ex' || unit === 'rex') && fontUnits(font)?.ex === undefined)
    return { n: n * 8, type: 'length' }
  const scale = unit === 'em' || unit === 'rem' ? 16 : factor(unit, font, true)
  if (scale !== undefined) return { n: n * scale, type: 'length' }
}

function argument(text: string, kind: string, font: FontStyle, signed = false) {
  const math = text.includes('(')
  const value = math ? calculation(text, (token) => number(token, font)) : number(text, font)
  if (!value) return
  const { n, type } = value
  if (type !== kind && !(kind === 'number' && type === '%') && !(type === 'number' && !math && n === 0))
    return
  if (!signed && !math && n < 0) return
  const finite = Number.isNaN(n) ? 0 : Math.max(-3.4028234663852886e38, Math.min(3.4028234663852886e38, n))
  return signed ? finite : Math.max(0, finite)
}

function shadowColor(input: string, font: FontStyle) {
  if (!input.includes('calc(')) return color(input)
  let text = ''
  let i = 0
  while (i < input.length) {
    const start = input.indexOf('calc(', i)
    if (start < 0) break
    text += input.slice(i, start)
    i = start + 5
    let depth = 1
    while (i < input.length && depth) {
      if (input[i] === '(') depth++
      if (input[i] === ')') depth--
      i++
    }
    const v = calculation(input.slice(start, i), (token) => number(token, font))
    if (!v || (v.type !== 'number' && v.type !== '%')) return
    text += v.type === '%' ? `${v.n * 100}%` : String(v.n)
  }
  return color(text + input.slice(i))
}

// Split only at top-level whitespace so functional colors and math stay intact.
function dropShadow(input: string, font: FontStyle) {
  const words: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i <= input.length; i++) {
    if (input[i] === '(') depth++
    if (input[i] === ')') depth--
    if (depth === 0 && (i === input.length || /\s/.test(input[i]))) {
      if (i > start) words.push(input.slice(start, i))
      start = i + 1
    }
  }
  if (words.length < 2 || words.length > 4) return
  let rgba = shadowColor(words[0], font)
  if (rgba !== undefined) words.shift()
  else {
    rgba = shadowColor(words[words.length - 1], font)
    if (rgba !== undefined) words.pop()
  }
  if (words.length < 2 || words.length > 3) return
  const x = argument(words[0], 'length', font, true)
  const y = argument(words[1], 'length', font, true)
  const blur = argument(words[2] ?? '0', 'length', font)
  if (x === undefined || y === undefined || blur === undefined) return
  return [x, y, blur, rgba ?? 255]
}

export function parseFilter(input: string, font: FontStyle): Step[] | undefined {
  const text = input
    .replace(/\\([a-fA-F0-9]{1,6})[ \t\n\r\f]?/g, (_, hex) => {
      const cp = Number.parseInt(hex, 16)
      return String.fromCodePoint(cp > 0 && cp <= 0x10ffff ? cp : 0xfffd)
    })
    .toLowerCase()
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim()
  if (text === 'none') return []
  if (!text) return
  const steps: Step[] = []
  const token = /\s*([a-z-]+)\(/y
  let i = 0
  while (i < text.length) {
    token.lastIndex = i
    const m = token.exec(text)
    if (!m) return
    const name = m[1]
    const start = token.lastIndex
    let depth = 1
    i = start
    while (i < text.length && depth) {
      if (text[i] === '(') depth++
      if (text[i] === ')') depth--
      i++
    }
    if (depth > 1) return
    const body = text.slice(start, depth ? i : i - 1).trim()
    if (name === 'url') continue
    if (name === 'drop-shadow') {
      const args = dropShadow(body, font)
      if (!args) return
      steps.push({ name, args })
      continue
    }
    const kind = name === 'blur' ? 'length' : name === 'hue-rotate' ? 'angle' : 'number'
    if (kind === 'number' && !amounts.includes(name)) return
    const v = argument(body || (kind === 'number' ? '1' : '0'), kind, font, kind === 'angle')
    if (v === undefined) return
    steps.push({ name, args: [amounts.indexOf(name) >= 3 ? Math.min(1, v) : v] })
  }
  return steps
}
