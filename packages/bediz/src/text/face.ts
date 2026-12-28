import { brotliDecompressSync } from 'node:zlib'
import { domString } from '../canvas/webidl.js'
import { calculation } from '../css/math.js'
import { job, render } from '../native/binding.js'

export const stretches = [
  'ultra-condensed',
  'extra-condensed',
  'condensed',
  'semi-condensed',
  'normal',
  'semi-expanded',
  'expanded',
  'extra-expanded',
  'ultra-expanded',
] as const
export type CanvasFontStretch = (typeof stretches)[number]
export const widths = [50, 62.5, 75, 87.5, 100, 112.5, 125, 150, 200]
// The OpenType wdth axis stores percentages. At a midpoint the wider class wins.
export function widthClass(percent: number | undefined, fallback: number) {
  if (percent === undefined) return fallback
  for (let i = 1; i < widths.length; i++) {
    if (percent < (widths[i - 1] + widths[i]) / 2) return i
  }
  return widths.length
}

export const slants = ['normal', 'italic', 'oblique']
export interface FontVariationAxis {
  tag: number
  value: number
  min: number
  max: number
  def: number
  hidden: boolean
}
export interface FontFaceDescriptors {
  weight?: string | number
  style?: string
  stretch?: string
}

type Range = [number, number]
export type Selection = { width: Range; angle: Range; weight: Range }
export type Face = {
  source: Buffer
  metricsOnly?: boolean
  subset?: { pages: number[]; bytes: Buffer }
  data: Buffer
  metrics: Buffer
  glyphEx: number
  family: string
  width: number
  weight: number
  slant: number
  axes: FontVariationAxis[]
  units: { ex: number; ch: number; cap: number; ic: number | undefined }
}

const degrees = new Map([
  ['deg', 1],
  ['turn', 360],
  ['grad', 0.9],
  ['rad', 180 / Math.PI],
])
export function literal(text: string) {
  const m = /^([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?$/.exec(text)
  if (!m) return
  if (!m[2]) return { n: Number(m[1]), type: 'number' }
  if (m[2] === '%') return { n: Number(m[1]), type: '%' }
  const scale = degrees.get(m[2])
  if (scale) return { n: Number(m[1]) * scale, type: 'angle' }
}

function single(n: number): Range {
  return [n, n]
}
function range(text: string, type: string, lo: number, hi: number): Range | undefined {
  // Separate a pair of CSS values only at top-level whitespace.
  let depth = 0
  const values: number[] = []
  for (let start = 0, i = 0; i <= text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] === ')') depth--
    if (i !== text.length && (depth !== 0 || !/\s/.test(text[i]))) continue
    const token = text.slice(start, i)
    start = i + 1
    if (!token) continue
    const v = literal(token) ?? calculation(token, literal)
    if (!v || v.type !== type || !Number.isFinite(v.n) || v.n < lo || v.n > hi || values.length >= 2) return
    values.push(v.n)
  }
  if (values.length) return [Math.min(...values), Math.max(...values)]
}

export function descriptors(input?: FontFaceDescriptors): Selection | undefined {
  if (input != null && Object(input) !== input)
    throw new TypeError("The provided value is not of type 'FontFaceDescriptors'.")
  const field = (v: unknown) =>
    v === undefined
      ? 'normal'
      : domString(v, '')
          .replace(/\/\*[\s\S]*?\*\//g, ' ')
          .trim()
          .toLowerCase()
  const style = field(input?.style)
  const weight = field(input?.weight)
  const stretch = field(input?.stretch)
  const auto = (s: string) => s === 'normal' || s === 'auto'
  const w = auto(weight) ? single(400) : weight === 'bold' ? single(700) : range(weight, 'number', 1, 1000)
  const i = stretches.indexOf(stretch as CanvasFontStretch)
  const wd = stretch === 'auto' ? single(100) : i >= 0 ? single(widths[i]) : range(stretch, '%', 0, Infinity)
  const a = auto(style)
    ? single(0)
    : style === 'italic' || style === 'oblique'
      ? single(14)
      : /^oblique\s/.test(style)
        ? range(style.slice(7).trim(), 'angle', -90, 90)
        : undefined
  if (w && wd && a) return { weight: w, width: wd, angle: a }
}

export function readFace(source: Buffer, registered = false): Face | undefined {
  try {
    let data = source
    const signature = source.readUInt32BE(0)
    if (signature === 0x774f4646) data = render(job(1, 1, [], [source], 'woff'))
    if (signature === 0x774f4632) {
      const info = render(job(1, 1, [], [source], 'woff2Info'))
      const start = info.readUInt32BE(0)
      const packed = source.subarray(start, start + info.readUInt32BE(4))
      const tables = brotliDecompressSync(packed, { maxOutputLength: info.readUInt32BE(8) })
      data = render(job(1, 1, [], [source, tables], 'woff2'))
    }
    const commands = registered ? [{ op: 'registerFont', args: [], text: '' }] : []
    const u = render(job(1, 1, commands, [data], 'font'))
    const ic = u.readDoubleBE(24)
    const units = {
      ex: u.readDoubleBE(0),
      ch: u.readDoubleBE(8),
      cap: u.readDoubleBE(16),
      ic: ic < 0 ? undefined : ic,
    }
    const axes: FontVariationAxis[] = []
    const count = u.readUInt16BE(44)
    let at = 46
    for (let i = 0; i < count; i++, at += 29) {
      const def = u.readDoubleBE(at + 12)
      axes.push({
        tag: u.readUInt32BE(at),
        min: u.readDoubleBE(at + 4),
        def,
        value: def,
        max: u.readDoubleBE(at + 20),
        hidden: !!u[at + 28],
      })
    }
    const end = at + 4 + u.readUInt32BE(at)
    const family = new TextDecoder('utf-16be', { fatal: true }).decode(u.subarray(at + 4, end))
    const metrics = end < u.length ? u.subarray(end) : data
    return {
      source,
      data,
      metrics,
      units,
      family,
      axes,
      glyphEx: u.readDoubleBE(32),
      weight: u.readUInt16BE(40),
      width: widthClass(axes.find((axis) => axis.tag === 0x77647468)?.def, u[42]),
      slant: u[43],
    }
  } catch {
    return
  }
}

export function fileStyle(face: Pick<Face, 'width' | 'slant' | 'weight'>): Selection {
  return {
    width: single(widths[face.width - 1]),
    angle: single(face.slant ? 14 : 0),
    weight: single(face.weight),
  }
}

// CSS width matching prefers narrower faces through 100%, wider above.
// Weight requests in [400,500] first search upward through 500.
function rank(target: number, [low, high]: Range, pivot: number, end = pivot) {
  if (target >= low && target <= high) return 0
  if (target >= pivot && target <= end && low > target && low <= end) return low - target
  const distance = target < low ? low - target : target - high
  const preferred = target <= end ? high < target : low > target
  return distance + (preferred ? end - pivot : 10000)
}

export function choose<T extends { selection: Selection; actual: Selection }>(
  family: { entries: T[] },
  width: number,
  angle: number,
  weight: number,
  actual: boolean,
) {
  let best = family.entries[0]
  if (family.entries.length === 1) return best
  let x = Infinity,
    y = Infinity,
    z = Infinity
  for (const entry of family.entries) {
    const s = actual ? entry.actual : entry.selection
    const w = rank(width, s.width, 100)
    const a = rank(angle, s.angle, 0)
    const b = rank(weight, s.weight, 400, 500)
    if (w < x || (w === x && (a < y || (a === y && b <= z)))) {
      best = entry
      x = w
      y = a
      z = b
    }
  }
  return best
}

export type Variations = { css: string; axes: Map<number, number> }

export function variationSettings(input: string, features = false): Variations | undefined {
  const axes = new Map<number, number>()
  const source = input.trim()
  if (/^normal$/i.test(source)) return { css: 'normal', axes }
  let i = 0
  const skip = () => {
    while (i < source.length) {
      if (/\s/.test(source[i])) i++
      else if (source.startsWith('/*', i)) {
        const stop = source.indexOf('*/', i + 2)
        i = stop < 0 ? source.length : stop + 2
      } else break
    }
  }
  while (true) {
    skip()
    const quote = source[i++]
    if (quote !== '"' && quote !== "'") return
    let tag = 0
    for (let n = 0; n < 4; n++) {
      if (source[i] === quote || i >= source.length) return
      let code = source.charCodeAt(i++)
      if (code === 92) {
        const hex = /^[a-f\d]{1,6}\s?/i.exec(source.slice(i, i + 7))?.[0]
        if (hex) {
          i += hex.length
          code = Number.parseInt(hex, 16)
        } else code = source.charCodeAt(i++)
      }
      if (code < 32 || code > 126) return
      tag = tag * 256 + code
    }
    if (source[i++] !== quote) return
    skip()
    let depth = 0
    const start = i
    while (i < source.length && (depth || source[i] !== ',')) {
      if (source.startsWith('/*', i)) {
        skip()
        continue
      }
      if (source[i] === '(') depth++
      if (source[i] === ')' && --depth < 0) return
      i++
    }
    const token = source
      .slice(start, i)
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .trim()
      .toLowerCase()
    if (features && (!token || token === 'on' || token === 'off')) axes.set(tag, token === 'off' ? 0 : 1)
    else {
      if (features && !token.includes('(') && !/^[+-]?\d+$/.test(token)) return
      const value = literal(token) ?? (token.includes('(') ? calculation(token, literal) : undefined)
      if (value?.type !== 'number') return
      const n = value.n || 0
      axes.set(
        tag,
        features
          ? Math.max(-2147483648, Math.min(2147483647, Math.round(n)))
          : Math.fround(Math.max(-3.4028234663852886e38, Math.min(3.4028234663852886e38, n))),
      )
    }
    if (i === source.length) break
    i++
  }
  const css = [...axes]
    .sort(([a], [b]) => a - b)
    .map(([key, n]) => {
      const name = String.fromCharCode(key >>> 24, (key >>> 16) & 255, (key >>> 8) & 255, key & 255)
      if (features && n === 1) return JSON.stringify(name)
      if (features && Math.abs(n) >= 1e6) {
        const [base, exponent] = n.toExponential(5).split('e+')
        return `${JSON.stringify(name)} ${Number(base)}e+${exponent.padStart(2, '0')}`
      }
      return `${JSON.stringify(name)} ${Number(n.toPrecision(6))}`
    })
    .join(', ')
  return { css, axes }
}
