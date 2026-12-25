import { type FontStyle, fontUnits } from './fonts.js'

const absolute = new Map([
  ['px', 1],
  ['in', 96],
  ['cm', 96 / 2.54],
  ['mm', 96 / 25.4],
  ['q', 96 / 101.6],
  ['pt', 96 / 72],
  ['pc', 16],
])
// CSS comments may surround a dimension, never separate it from its unit.
const dimension = /([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)([a-z_]+)/iy
function afterComments(text: string, i: number) {
  while (text.startsWith('/*', i)) {
    const end = text.indexOf('*/', i + 2)
    if (end < 0) return text.length
    i = end + 2
  }
  return i
}
const detached = /^(?:r?lh|(?:[lsd]?v|cq)(?:w|h|i|b|min|max))$/
const maxFloat = 3.4028234663852886e38

export const noSpacing = { value: 0, unit: 'px', raw: '0px', px: 0 }
type Spacing = typeof noSpacing

function cssNumber(n: number) {
  if (n === 0) return '0'
  const text = n.toPrecision(6)
  return text.includes('e') ? text : String(Number(text))
}

// Setting the font again resolves relative lengths before the new face
// supplies glyph metrics. Setting a spacing property reads the current face.
export function factor(unit: string, font: FontStyle, realized: boolean) {
  const fixed = absolute.get(unit)
  if (fixed !== undefined) return fixed
  if (detached.test(unit)) return 0
  if (unit === 'em' || unit === 'rem' || unit === '__qem') return font.size
  const key = unit.replace(/^r/, '')
  if (key !== 'ex' && key !== 'ch' && key !== 'cap' && key !== 'ic') return
  const units = realized ? fontUnits(font) : undefined
  return font.size * (units?.[key] ?? (key === 'ic' ? 1 : key === 'ex' ? 0.5 : 0))
}

function pixels(value: number, factor: number) {
  return Math.fround(Math.max(-maxFloat, Math.min(maxFloat, value * factor)))
}

export function spacing(input: string, prev: Spacing, font: FontStyle): Spacing {
  if (input === prev.raw) return prev
  dimension.lastIndex = afterComments(input, 0)
  const match = dimension.exec(input)
  if (!match || afterComments(input, dimension.lastIndex) !== input.length) return prev
  const unit = match[2].toLowerCase()
  const value = pixels(Number(match[1]), 1)
  if (value === prev.value && unit === prev.unit) return prev
  const multiplier = factor(unit, font, true)
  if (multiplier === undefined) return prev
  const raw = cssNumber(value) + (unit === '__qem' ? 'em' : unit)
  return { value, unit, raw, px: pixels(value, multiplier) }
}

export function refit(length: Spacing, font: FontStyle): Spacing {
  if (length.value === 0 || absolute.has(length.unit)) return length
  return { ...length, px: pixels(length.value, factor(length.unit, font, false) ?? 0) }
}
