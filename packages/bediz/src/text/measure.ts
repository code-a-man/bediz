import { render } from '../native/binding.js'
import type { Match } from './fonts.js'

export type Align = 'start' | 'end' | 'left' | 'center' | 'right'
export type Direction = 'ltr' | 'rtl' | 'inherit'
export const baselines = ['alphabetic', 'top', 'hanging', 'middle', 'ideographic', 'bottom'] as const
export type Baseline = (typeof baselines)[number]

export function alignment(align: Align, dir: Direction) {
  if (align === 'center') return 1
  if (align === 'left' || align === 'right') return align === 'left' ? 0 : 2
  return (align === 'start') === (dir === 'rtl') ? 2 : 0
}

class TextMetrics {
  #data: Buffer
  constructor(data: Buffer) {
    this.#data = data
  }
  get [Symbol.toStringTag]() {
    return 'TextMetrics'
  }
  get width() {
    return this.#data.readDoubleBE(0)
  }
  get actualBoundingBoxLeft() {
    return this.#data.readDoubleBE(8)
  }
  get actualBoundingBoxRight() {
    return this.#data.readDoubleBE(16)
  }
  get fontBoundingBoxAscent() {
    return this.#data.readDoubleBE(24)
  }
  get fontBoundingBoxDescent() {
    return this.#data.readDoubleBE(32)
  }
  get actualBoundingBoxAscent() {
    return this.#data.readDoubleBE(40)
  }
  get actualBoundingBoxDescent() {
    return this.#data.readDoubleBE(48)
  }
  get hangingBaseline() {
    return this.#data.readDoubleBE(56)
  }
  get alphabeticBaseline() {
    return this.#data.readDoubleBE(64)
  }
  get ideographicBaseline() {
    return this.#data.readDoubleBE(72)
  }
  get emHeightAscent() {
    return this.#data.readDoubleBE(80)
  }
  get emHeightDescent() {
    return this.#data.readDoubleBE(88)
  }
}

for (const key of Object.getOwnPropertyNames(TextMetrics.prototype)) {
  if (key !== 'constructor') Object.defineProperty(TextMetrics.prototype, key, { enumerable: true })
}

export type { TextMetrics }

// Cache private native responses, never the caller's extensible TextMetrics.
let recent:
  | {
      font: Buffer
      size: number
      align: number
      baseline: number
      letter: number
      word: number
      flags: number
      features?: Buffer
      ink?: Buffer
      entries: Map<string, Buffer>
    }
  | undefined

export function clearMeasurements() {
  recent = undefined
}

export function measure(
  font: Buffer,
  size: number,
  text: string,
  align: number,
  baseline: number,
  letter: number,
  word: number,
  rtl: boolean,
  match: Match,
) {
  if (!size) return new TextMetrics(Buffer.alloc(96))
  const system = !match.features && match.axes && (match.flags & 6 || /\p{Script=Arabic}/u.test(text))
  const flags =
    Number(rtl) |
    (match.axes ? 2 : 0) |
    (match.installed ? 8 : 0) |
    (system || match.flags & 32 ? 16 | ((match.flags & 6) << 4) : 0) |
    (match.axes?.length || match.flags & 64 ? 128 : 0)
  if (
    !recent ||
    recent.font !== font ||
    recent.features !== match.features ||
    recent.size !== size ||
    recent.align !== align ||
    recent.baseline !== baseline ||
    recent.letter !== letter ||
    recent.word !== word ||
    recent.flags !== flags
  ) {
    const ink = font.readUInt32BE(0) === 0x4f54544f ? Buffer.alloc(128 * 36) : undefined
    recent = {
      font,
      size,
      align,
      baseline,
      letter,
      word,
      flags,
      features: match.features,
      ink,
      entries: new Map(),
    }
  }
  const result = recent.entries.get(text)
  if (result) return new TextMetrics(result)
  // A leading zero distinguishes this single query from a JSON drawing job.
  const commands = Buffer.allocUnsafe(28 + Buffer.byteLength(text))
  commands[0] = 0
  commands[1] = align | (match.features ? 128 : 0)
  commands[2] = baseline
  commands.writeDoubleBE(size, 3)
  commands.writeDoubleBE(letter, 11)
  commands.writeDoubleBE(word, 19)
  commands[27] = flags | (recent.ink ? 4 : 0)
  commands.write(text, 28)
  const resources = recent.ink ? [font, recent.ink] : [font]
  if (match.features) resources.push(match.features)
  if (system && match.axes) {
    resources.push(match.face.data)
    if (match.axes.length) resources.push(match.axes)
  }
  const data = render({ commands, resources })
  if (text.length <= 256) {
    if (recent.entries.size === 256) recent.entries.clear()
    recent.entries.set(text, data)
  }
  return new TextMetrics(data)
}

type RunBounds = Pick<
  TextMetrics,
  | 'width'
  | 'actualBoundingBoxLeft'
  | 'actualBoundingBoxRight'
  | 'actualBoundingBoxAscent'
  | 'actualBoundingBoxDescent'
>

export function measureRuns(primary: TextMetrics, parts: RunBounds[], align: number) {
  const data = Buffer.alloc(96)
  const width = parts.reduce((total, part) => total + part.width, 0)
  let x = (-width * align) / 2
  let left = -Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = -Infinity
  for (const part of parts) {
    left = Math.max(left, part.actualBoundingBoxLeft - x)
    right = Math.max(right, part.actualBoundingBoxRight + x)
    top = Math.max(top, part.actualBoundingBoxAscent)
    bottom = Math.max(bottom, part.actualBoundingBoxDescent)
    x += part.width
  }
  const metrics = [
    width,
    left,
    right,
    primary.fontBoundingBoxAscent,
    primary.fontBoundingBoxDescent,
    top + primary.alphabeticBaseline,
    bottom - primary.alphabeticBaseline,
    primary.hangingBaseline,
    primary.alphabeticBaseline,
    primary.ideographicBaseline,
    primary.emHeightAscent,
    primary.emHeightDescent,
  ]
  for (const [i, value] of metrics.entries()) data.writeDoubleBE(value, i * 8)
  return new TextMetrics(data)
}
