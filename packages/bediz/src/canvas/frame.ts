import type { DOMMatrixInit } from '../../vendor/geometry.cjs'
import { color } from '../css/color.js'
import {
  type Bitmap,
  type ColorSpace,
  imageLevel,
  inSpace,
  type SvgSource,
  svgTile,
} from '../image/assets.js'
import { maxRasterPixels } from '../image/pixels.js'
import { type Command, job, render } from '../native/binding.js'
import { defaultFont } from '../text/fonts.js'
import type { Align, Baseline, Direction } from '../text/measure.js'
import { noSpacing } from '../text/spacing.js'
import type { Canvas } from './canvas.js'
import { domString, finite, invalid, matrixDictionary, numeric, requireArgs } from './webidl.js'

export type Antialias = 'default' | 'none' | 'gray' | 'subpixel'
export type Cap = 'butt' | 'round' | 'square'
export type Join = 'miter' | 'round' | 'bevel'
export const caps: Cap[] = ['butt', 'round', 'square']
export const joins: Join[] = ['miter', 'round', 'bevel']
export const identity = [1, 0, 0, 1, 0, 0]

function displayOffset(t: number) {
  const exp = t.toExponential(5)
  const exponent = Number(exp.split('e')[1])
  return exponent < -6 || exponent >= 6 ? exp : String(Number(exp))
}

export function gradient(method: string, count: number, values: number[]) {
  const prefix = `Failed to execute '${method}' on 'CanvasRenderingContext2D': `
  requireArgs(prefix, count, values.length)
  const strict = method === 'createConicGradient'
  const coords = values.map((v) => (!strict && typeof v === 'number' ? v : finite(v, prefix)))
  if (coords.length === 6 && (coords[2] < 0 || coords[5] < 0)) {
    throw new DOMException(
      `${prefix}The ${coords[2] < 0 ? 'r0' : 'r1'} provided is less than 0.`,
      'IndexSizeError',
    )
  }
  return new CanvasGradient(coords)
}

const stops = new WeakMap<CanvasGradient, number[]>()
export class CanvasGradient {
  constructor(coords: number[]) {
    stops.set(this, [coords.length, ...coords])
  }
  addColorStop(offset: number, value: string) {
    const prefix = "Failed to execute 'addColorStop' on 'CanvasGradient': "
    // biome-ignore lint/complexity/noArguments: preserve the WebIDL method length
    requireArgs(prefix, arguments.length, 2)
    const t = finite(offset, prefix)
    const css = domString(value, prefix)
    if (t < 0 || t > 1)
      throw new DOMException(
        `${prefix}The provided value (${displayOffset(t)}) is outside the range (0.0, 1.0).`,
        'IndexSizeError',
      )
    const rgba = color(css)
    if (rgba === undefined)
      throw new DOMException(
        `${prefix}The value provided ('${css}') could not be parsed as a color.`,
        'SyntaxError',
      )
    stops.get(this)?.push(t, rgba)
  }
}

export const modesForPattern = ['repeat', 'repeat-x', 'repeat-y', 'no-repeat'] as const
export type Repetition = (typeof modesForPattern)[number] | '' | null
type Pattern = (Bitmap | { svg: SvgSource; width: number; height: number }) & {
  repeat: number
  matrix: number[]
  kind: 'image' | 'canvas' | 'data' | 'svg'
}
const patterns = new WeakMap<CanvasPattern, Pattern>()

export class CanvasPattern {
  constructor(
    bitmap: Bitmap | { svg: SvgSource; width: number; height: number },
    repeat: number,
    kind: Pattern['kind'],
  ) {
    patterns.set(this, { ...bitmap, repeat, kind, matrix: identity })
  }
  setTransform(transform: DOMMatrixInit | null = null) {
    const pattern = patterns.get(this)
    if (!pattern) throw new TypeError('Illegal invocation')
    const m = matrixDictionary(transform, "Failed to execute 'setTransform' on 'CanvasPattern': ", true)
    // JSON cannot represent a NaN matrix. A singular matrix also samples transparent.
    const limit = 3.4028234663852886e38
    pattern.matrix = m.some(Number.isNaN)
      ? [0, 0, 0, 0, 0, 0]
      : m.map((v) => Math.fround(Math.max(-limit, Math.min(limit, v))))
  }
}

export type Style = string | CanvasGradient | CanvasPattern
function paint(frame: Frame, style: Style, rgba: number) {
  if (typeof style === 'string') return [rgba]
  return paintResource(frame, style)
}

function paintResource(frame: Frame, style: CanvasPattern | CanvasGradient) {
  const p = patterns.get(style as CanvasPattern)
  if (p) {
    let bitmap: Bitmap
    if ('svg' in p) {
      const state = frame.state
      // With both origins aligned, no sample can reach past the canvas.
      // Keep the original repeat period on axes shorter than the canvas.
      const crop =
        !state.shadowColor &&
        state.filter === 'none' &&
        identity.every((v, i) => p.matrix[i] === v && state.matrix[i] === v)
      const width = crop ? Math.min(p.width, frame.w) : p.width
      const height = crop ? Math.min(p.height, frame.h) : p.height
      bitmap = svgTile(p.svg, p.width, p.height, width, height, false)
    } else bitmap = p
    const source = inSpace(bitmap, frame.space)
    // SVG stores the original tile and its transform for the reader to scale.
    if ((p.kind !== 'image' || frame.vector) && frame.space === 'srgb') {
      const args = [0, frame.resource(source.data), source.width, source.height, p.repeat, ...p.matrix]
      if (frame.state.imageSmoothingEnabled && frame.state.imageSmoothingQuality !== 'low')
        args.push(p.kind === 'canvas' || p.kind === 'svg' ? 2 : 1)
      return args
    }
    const [a, b, c, d] = frame.state.matrix
    const [u, v, w, h, x, y] = p.matrix
    // Decode scale uses pattern × CTM. Painting uses CTM × pattern.
    const sx = Math.fround(Math.hypot(u * a + w * b, v * a + h * b))
    const sy = Math.fround(Math.hypot(u * c + w * d, v * c + h * d))
    const level = imageLevel(
      source,
      0,
      0,
      source.width,
      source.height,
      sx,
      sy,
      frame.state.imageSmoothingEnabled,
      false,
    )
    if (!level) return [0]
    const kx = Math.fround(1 / Math.fround(level.width / source.width)),
      ky = Math.fround(1 / Math.fround(level.height / source.height))
    return [
      0,
      frame.resource(level.data),
      level.width,
      level.height,
      p.repeat,
      Math.fround(u * kx),
      Math.fround(v * kx),
      Math.fround(w * ky),
      Math.fround(h * ky),
      x,
      y,
      frame.state.imageSmoothingEnabled ? 3 : 0,
    ]
  }
  return stops.get(style as CanvasGradient) ?? []
}

export const qualities = ['low', 'medium', 'high'] as const
export type ImageSmoothingQuality = (typeof qualities)[number]

function defaults() {
  return {
    matrix: identity,
    clipped: false,
    fillStyle: '#000000' as Style,
    strokeStyle: '#000000' as Style,
    strokeRgba: 255,
    lineWidth: 1,
    lineCap: 'butt' as Cap,
    lineJoin: 'miter' as Join,
    miterLimit: 10,
    lineDashOffset: 0,
    dash: [] as number[],
    rgba: 255,
    filter: 'none',
    shadowColor: 0,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    antialias: 'default' as Antialias,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'low' as ImageSmoothingQuality,
    font: defaultFont,
    letterSpacing: noSpacing,
    wordSpacing: noSpacing,
    lang: 'inherit',
    textAlign: 'start' as Align,
    textBaseline: 'alphabetic' as Baseline,
    direction: 'ltr' as Direction,
  }
}

export const SvgExportFlag = { ConvertTextToPaths: 1, NoPrettyXML: 2, RelativePathEncoding: 4 } as const
export type SvgExportFlag = (typeof SvgExportFlag)[keyof typeof SvgExportFlag]
export interface ContextAttributes {
  colorSpace?: ColorSpace
  alpha?: boolean
  colorType?: 'unorm8' | 'float16'
  desynchronized?: boolean
  toneMapping?: { mode?: 'standard' | 'extended' }
  willReadFrequently?: boolean
}

// Web IDL converts every dictionary member in name order, including WebGL
// members. A getter may resize the canvas or acquire the context itself.
export function contextOptions(settings: ContextAttributes, svg: boolean) {
  const dict = settings as Record<string, unknown>
  const prefix = `Failed to execute 'getContext' on '${svg ? 'SVGCanvas' : 'HTMLCanvasElement'}': `
  function member(key: string, type: string, values: string[]) {
    const raw = dict[key]
    if (raw === undefined) return undefined
    const where = `${prefix}Failed to read the '${key}' property from 'CanvasContextCreationAttributesModule': `
    const value = domString(raw, where)
    if (values.includes(value)) return value
    return invalid(where, `The provided value '${value}' is not a valid enum value of type ${type}.`)
  }
  const alpha = dict.alpha
  void dict.antialias
  const colorSpace =
    member('colorSpace', 'PredefinedColorSpace', [
      'srgb',
      'display-p3',
      'rec2020',
      'rec2100-hlg',
      'rec2100-pq',
      'srgb-linear',
      'display-p3-linear',
      'rec2100-linear',
    ]) ?? 'srgb'
  const colorType = member('colorType', 'CanvasPixelFormat', ['unorm8', 'float16'])
  void dict.depth
  const desynchronized = Boolean(dict.desynchronized)
  void dict.failIfMajorPerformanceCaveat
  member('powerPreference', 'CanvasPowerPreference', ['default', 'high-performance', 'low-power'])
  void dict.premultipliedAlpha
  void dict.preserveDrawingBuffer
  void dict.stencil
  const willReadFrequently =
    member('willReadFrequently', 'CanvasWillReadFrequently', ['true', 'false', 'undefined']) === 'true'
  void dict.xrCompatible
  if (colorSpace !== 'srgb' && colorSpace !== 'display-p3') {
    invalid(
      prefix,
      `The provided value '${colorSpace}' is not a valid enum value of the type PredefinedColorSpace.`,
    )
  }
  return {
    alpha: alpha === undefined || Boolean(alpha),
    colorSpace,
    colorType,
    desynchronized,
    willReadFrequently,
  } as const
}

export function dimension(value: number, name: 'width' | 'height', svg: boolean, initial = false) {
  const type = svg ? 'SVGCanvas' : 'HTMLCanvasElement'
  const input = numeric(value, `Failed to set the '${name}' property on '${type}': `)
  const n = input >>> 0
  // Constructors distinguish explicit zero from a value that converts to zero.
  if (n > 0x7fffffff || (initial && n === 0 && input !== 0)) return name === 'width' ? 300 : 150
  return n
}

const paints = new Set([
  'fill',
  'stroke',
  'fillRect',
  'strokeRect',
  'fillText',
  'strokeText',
  'drawImage',
  'drawFloatImage',
  'solidImage',
  'drawSvg',
  'putImageData',
  'clearRect',
])

export class Frame {
  colorType: 'unorm8' | 'float16' = 'unorm8'
  desynchronized = false
  willReadFrequently = false
  annotations?: Command[]
  get vector() {
    return this.svg !== undefined || !!this.annotations
  }
  commands: Command[] = []
  resources: Buffer[] = []
  bytes = 0
  snapshot?: Buffer
  layer?: { key: string; pixels: Buffer }
  font?: Buffer
  fontAxes?: Buffer
  pathStarted = false
  lastPathSegment?: Command
  state = defaults()
  stack: (typeof this.state)[] = []
  constructor(
    readonly w: number,
    readonly h: number,
    public colorSpace?: ColorSpace,
    readonly svg?: SvgExportFlag,
    public alpha = true,
  ) {
    if (
      !Number.isInteger(w) ||
      !Number.isInteger(h) ||
      w < 0 ||
      h < 0 ||
      Math.max(1, w) * Math.max(1, h) > maxRasterPixels
    )
      throw new RangeError('Invalid canvas size')
    if (colorSpace === 'display-p3') this.add('displayP3')
    if (!alpha) this.makeOpaque()
  }
  enableFloat16() {
    this.colorType = 'float16'
    this.commands.splice(this.alpha ? 0 : 1, 0, { op: 'float16', args: [], text: '' })
  }
  makeOpaque() {
    this.alpha = false
    if (!this.empty) this.commands.unshift({ op: 'opaque', args: [], text: '' })
  }
  resize(w: number, h: number) {
    const next = new Frame(w, h, this.colorSpace, this.svg, this.alpha)
    if (this.colorType === 'float16') next.enableFloat16()
    next.desynchronized = this.desynchronized
    next.willReadFrequently = this.willReadFrequently
    if (this.annotations) next.annotations = []
    return next
  }
  get space() {
    return this.colorSpace ?? 'srgb'
  }
  add(op: string, args: number[] = [], text = '') {
    if (!args.every(Number.isFinite)) return
    if (this.commands.length >= 1000000) throw new RangeError('Too many drawing commands')
    this.snapshot = undefined
    this.layer = undefined
    this.commands.push({ op, args, text })
    // Collapse completed paints when source snapshots dwarf the target.
    // Replay the current path, clip and state stack over the saved pixels.
    if (this.bytes >= 32 * 1024 * 1024 && this.bytes > this.w * this.h * 8 && !this.empty && paints.has(op)) {
      this.#collapse()
    }
  }
  #collapse() {
    const half = this.colorType === 'float16'
    const read = this.alpha || half ? undefined : [0, 0, this.w, this.h]
    const pixels = render(
      job(this.w, this.h, this.commands, this.resources, half ? 'data' : 'raw', undefined, read),
    )
    this.replacePixels(pixels, half)
  }
  // A complete putImageData ignores the current clip and transform. Keep
  // drawing state and paths, but no earlier paint can affect these pixels.
  replacePixels(pixels: Buffer, stored = false) {
    this.snapshot = undefined
    this.layer = undefined
    this.resources = [pixels]
    this.bytes = pixels.length
    this.font = undefined
    this.fontAxes = undefined
    this.commands = this.commands.filter((c) => !paints.has(c.op) && c.op !== 'font' && c.op !== 'systemFont')
    const header = Number(!this.alpha) + Number(this.colorType === 'float16')
    this.commands.splice(header, 0, {
      op: 'putImageData',
      args: [0, this.w, this.h, 0, 0, 0, 0, this.w, this.h],
      text: stored ? 'stored' : '',
    })
  }
  fill() {
    return paint(this, this.state.fillStyle, this.state.rgba)
  }
  // Append fixed-size pen fields directly to a new command. Keep
  // variable-length dashes and paint data out of function arguments.
  pen(args: number[] = []) {
    const s = this.state
    args.push(
      s.lineWidth,
      caps.indexOf(s.lineCap),
      joins.indexOf(s.lineJoin),
      s.miterLimit,
      s.lineDashOffset,
      s.dash.length,
    )
    return s.dash.length ? [...args, ...s.dash] : args
  }
  stroke(prefix?: number[]) {
    const args = this.pen(prefix)
    const s = this.state
    if (typeof s.strokeStyle !== 'string') return [...args, ...paintResource(this, s.strokeStyle)]
    args.push(s.strokeRgba)
    return args
  }
  resource(data: Buffer) {
    const index = this.resources.indexOf(data)
    if (index >= 0) return index
    if (this.bytes + data.length > 256 * 1024 * 1024) throw new RangeError('Canvas resource limit exceeded')
    this.bytes += data.length
    return this.resources.push(data) - 1
  }
  get empty() {
    return !this.w || !this.h
  }
  pixels(method: string, half = false) {
    if (this.empty)
      throw new DOMException(
        `Failed to execute '${method}' on 'CanvasRenderingContext2D': The image argument is a canvas element with a width or height of 0.`,
        'InvalidStateError',
      )
    // Immutable and private. Repeated worker jobs can share the snapshot,
    // while further drawing invalidates it and allocates a new one.
    if (this.snapshot?.length !== this.w * this.h * (half ? 8 : 4)) {
      // Write directly into the shared snapshot for large RGBA sources.
      // Opaque and float canvases require the normal source conversion.
      const area = this.w * this.h
      if (
        !half &&
        this.alpha &&
        this.colorType === 'unorm8' &&
        !this.font &&
        !this.vector &&
        area >= 65536 &&
        area <= 4194304
      ) {
        this.snapshot = render(
          job(this.w, this.h, this.commands, this.resources, 'raw', undefined, 'snapshot'),
        )
        return this.snapshot
      }
      const pixels = render(job(this.w, this.h, this.commands, this.resources, half ? 'data' : 'raw'))
      this.snapshot = Buffer.from(new SharedArrayBuffer(pixels.length))
      this.snapshot.set(pixels)
    }
    return this.snapshot
  }
}

export const frames = new WeakMap<Canvas, Frame>()
export function frame(canvas: Canvas) {
  const f = frames.get(canvas)
  if (!f) throw new TypeError('Invalid canvas')
  return f
}

export function isCanvas(source: unknown): source is Canvas {
  return frames.has(source as Canvas)
}
