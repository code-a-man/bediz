import { DOMMatrix, type DOMMatrixInit } from '../../vendor/geometry.cjs'
import { color } from '../css/color.js'
import { parseFilter } from '../css/filter.js'
import { type Image, ImageData, type ImageDataSettings, readSpace } from '../image/assets.js'
import { job, render } from '../native/binding.js'
import { type CanvasFontStretch, stretches, variationSettings } from '../text/face.js'
import { parseFont } from '../text/fonts.js'
import { type Align, type Baseline, baselines, type Direction, type TextMetrics } from '../text/measure.js'
import { refit, spacing } from '../text/spacing.js'
import type { Canvas } from './canvas.js'
import { drawCanvas, drawImage, type ImageArgs } from './draw-image.js'
import { appendSegment, applyPath, queryPath } from './draw-path.js'
import { drawText, measureText } from './draw-text.js'
import {
  CanvasGradient,
  CanvasPattern,
  type Cap,
  caps,
  frame,
  frames,
  gradient,
  type ImageSmoothingQuality,
  identity,
  type Join,
  joins,
  type Repetition,
  type Style,
} from './frame.js'
import { Path2D, PathCommands, type Rule } from './path.js'
import { createPattern } from './pattern.js'
import { domString, matrixArgs, numeric } from './webidl.js'

const modes = [
  'source-over',
  'source-in',
  'source-out',
  'source-atop',
  'destination-over',
  'destination-in',
  'destination-out',
  'destination-atop',
  'copy',
  'xor',
  'lighter',
  'multiply',
  'screen',
  'clear',
  'darken',
  'lighten',
  'difference',
  'exclusion',
  'overlay',
  'hard-light',
  'soft-light',
  'color-dodge',
  'color-burn',
  'hue',
  'saturation',
  'color',
  'luminosity',
]

export type SKRSContext2D = CanvasRenderingContext2D

export class CanvasRenderingContext2D extends PathCommands {
  constructor(readonly canvas: Canvas) {
    super()
  }
  get #f() {
    return frame(this.canvas)
  }
  #annotate(op: string, left: number, top: number, right: number, bottom: number, text: string) {
    const f = this.#f
    if (!f.annotations || ![left, top, right, bottom].every(Number.isFinite)) return
    const [a, b, c, d, e, g] = f.state.matrix
    const xs = [
      a * left + c * top + e,
      a * right + c * top + e,
      a * right + c * bottom + e,
      a * left + c * bottom + e,
    ]
    const ys = [
      b * left + d * top + g,
      b * right + d * top + g,
      b * right + d * bottom + g,
      b * left + d * bottom + g,
    ]
    const args =
      op === 'destination'
        ? [xs[0], ys[0]]
        : [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    if (args.every(Number.isFinite)) f.annotations.push({ op, args, text: String(text) })
  }
  annotateLinkUrl(left: number, top: number, right: number, bottom: number, url: string) {
    this.#annotate('url', left, top, right, bottom, url)
  }
  annotateNamedDestination(x: number, y: number, name: string) {
    this.#annotate('destination', x, y, x, y, name)
  }
  annotateLinkToDestination(left: number, top: number, right: number, bottom: number, name: string) {
    this.#annotate('link', left, top, right, bottom, name)
  }
  getContextAttributes() {
    return {
      alpha: this.#f.alpha,
      colorSpace: this.#f.space,
      colorType: this.#f.colorType,
      desynchronized: this.#f.desynchronized,
      toneMapping: { mode: 'standard' },
      willReadFrequently: this.#f.willReadFrequently,
    }
  }
  get fillStyle() {
    return this.#f.state.fillStyle
  }
  set fillStyle(value: Style) {
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) this.#f.state.fillStyle = value
    else if (typeof value === 'string') {
      const rgba = color(value)
      if (rgba !== undefined) Object.assign(this.#f.state, { fillStyle: value, rgba })
    }
  }
  get strokeStyle() {
    return this.#f.state.strokeStyle
  }
  set strokeStyle(value: Style) {
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) this.#f.state.strokeStyle = value
    else if (typeof value === 'string') {
      const strokeRgba = color(value)
      if (strokeRgba !== undefined) Object.assign(this.#f.state, { strokeStyle: value, strokeRgba })
    }
  }
  get lineWidth() {
    return this.#f.state.lineWidth
  }
  set lineWidth(v: number) {
    if (v > 0 && Number.isFinite(v)) this.#f.state.lineWidth = v
  }
  get lineCap() {
    return this.#f.state.lineCap
  }
  set lineCap(v: Cap) {
    if (caps.includes(v)) this.#f.state.lineCap = v
  }
  get lineJoin() {
    return this.#f.state.lineJoin
  }
  set lineJoin(v: Join) {
    if (joins.includes(v)) this.#f.state.lineJoin = v
  }
  get miterLimit() {
    return this.#f.state.miterLimit
  }
  set miterLimit(v: number) {
    if (v > 0 && Number.isFinite(v)) this.#f.state.miterLimit = v
  }
  get lineDashOffset() {
    return this.#f.state.lineDashOffset
  }
  set lineDashOffset(v: number) {
    if (Number.isFinite(v)) this.#f.state.lineDashOffset = v
  }
  getLineDash() {
    return this.#f.state.dash.slice()
  }
  setLineDash(segments: number[]) {
    const dash = Array.from(segments, Number)
    if (dash.some((v) => !Number.isFinite(v) || v < 0)) return
    this.#f.state.dash = dash.length % 2 ? dash.concat(dash) : dash
  }
  createPattern(source: Canvas | Image | ImageData, repetition: Repetition): CanvasPattern | null {
    // biome-ignore lint/complexity/noArguments: WebIDL requires both arguments
    return createPattern(this.canvas, arguments.length, source, repetition)
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
    // biome-ignore lint/complexity/noArguments: preserve the WebIDL method length
    return gradient('createLinearGradient', arguments.length, [x0, y0, x1, y1])
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
    // biome-ignore lint/complexity/noArguments: preserve the WebIDL method length
    return gradient('createRadialGradient', arguments.length, [x0, y0, r0, x1, y1, r1])
  }
  createConicGradient(angle: number, x: number, y: number) {
    // biome-ignore lint/complexity/noArguments: preserve the WebIDL method length
    return gradient('createConicGradient', arguments.length, [angle, x, y])
  }
  getTransform() {
    return new DOMMatrix(this.#f.state.matrix.slice())
  }
  #matrix(values: number[]) {
    if (!values.every(Number.isFinite)) return
    this.#f.add('matrix', values)
    this.#f.state.matrix = values
  }
  setTransform(matrix?: DOMMatrixInit): void
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void
  setTransform(...args: unknown[]) {
    if (!(#matrix in this)) throw new TypeError('Illegal invocation')
    const values = matrixArgs(args)
    if (values.every(Number.isFinite)) {
      const max = 3.4028234663852886e38
      this.#matrix(values.map((v) => Math.fround(Math.min(max, Math.max(-max, v)))))
    }
  }
  resetTransform() {
    this.#matrix(identity)
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const [u, v, w, h, x, y] = this.#f.state.matrix
    this.#matrix([
      u * a + w * b,
      v * a + h * b,
      u * c + w * d,
      v * c + h * d,
      u * e + w * f + x,
      v * e + h * f + y,
    ])
  }
  translate(x: number, y: number) {
    const [a, b, c, d] = this.#f.state.matrix
    if (a * d !== b * c) this.transform(1, 0, 0, 1, x, y)
  }
  scale(x: number, y: number) {
    this.transform(x, 0, 0, y, 0, 0)
  }
  rotate(angle: number) {
    const s = Math.sin(angle),
      c = Math.cos(angle)
    this.transform(c, s, -s, c, 0, 0)
  }
  get font() {
    return this.#f.state.font.css
  }
  set font(value: string) {
    const font = parseFont(
      domString(value, "Failed to set the 'font' property on 'CanvasRenderingContext2D': "),
    )
    if (!font) return
    font.variations = this.#f.state.font.variations
    font.adjust = this.#f.state.font.adjust
    this.#f.state.font = font
    this.#refitSpacing()
  }
  get fontSizeAdjust() {
    return String(this.#f.state.font.adjust ?? 'none')
  }
  set fontSizeAdjust(value: string) {
    const css = domString(value, "Failed to set 'fontSizeAdjust': ").trim().toLowerCase()
    if (css !== 'none' && (!/^(?:\d*\.)?\d+$/.test(css) || !Number.isFinite(Number(css)))) return
    this.#f.state.font = { ...this.#f.state.font, adjust: css === 'none' ? undefined : Number(css) }
  }
  get fontVariationSettings() {
    return this.#f.state.font.variations?.css ?? 'normal'
  }
  set fontVariationSettings(value: string) {
    const variations = variationSettings(
      domString(value, "Failed to set the 'fontVariationSettings' property on 'CanvasRenderingContext2D': "),
    )
    if (variations) this.#f.state.font = { ...this.#f.state.font, variations }
  }
  get fontStretch() {
    return this.#f.state.font.stretch
  }
  set fontStretch(value: CanvasFontStretch) {
    const stretch = domString(
      value,
      "Failed to set the 'fontStretch' property on 'CanvasRenderingContext2D': ",
    ) as CanvasFontStretch
    if (!stretches.includes(stretch) || stretch === this.fontStretch) return
    this.#f.state.font = { ...this.#f.state.font, stretch }
    this.#refitSpacing()
  }
  #refitSpacing() {
    const state = this.#f.state
    state.letterSpacing = refit(state.letterSpacing, state.font)
    state.wordSpacing = refit(state.wordSpacing, state.font)
  }
  get lang() {
    return this.#f.state.lang
  }
  set lang(value: string) {
    const lang = domString(value, "Failed to set the 'lang' property on 'CanvasRenderingContext2D': ")
    if (lang === this.lang) return
    this.#f.state.lang = lang
    this.#refitSpacing()
  }
  get letterSpacing() {
    return this.#f.state.letterSpacing.raw
  }
  set letterSpacing(value: string) {
    this.#setSpacing('letterSpacing', value)
  }
  get wordSpacing() {
    return this.#f.state.wordSpacing.raw
  }
  set wordSpacing(value: string) {
    this.#setSpacing('wordSpacing', value)
  }
  #setSpacing(key: 'letterSpacing' | 'wordSpacing', value: string) {
    const input = domString(value, `Failed to set the '${key}' property on 'CanvasRenderingContext2D': `)
    const state = this.#f.state
    state[key] = spacing(input, state[key], state.font)
  }
  get textAlign() {
    return this.#f.state.textAlign
  }
  set textAlign(value: Align) {
    const s = domString(value, "Failed to set the 'textAlign' property on 'CanvasRenderingContext2D': ")
    if (s === 'start' || s === 'end' || s === 'center' || s === 'left' || s === 'right')
      this.#f.state.textAlign = s
  }
  get textBaseline() {
    return this.#f.state.textBaseline
  }
  set textBaseline(value: Baseline) {
    const s = domString(
      value,
      "Failed to set the 'textBaseline' property on 'CanvasRenderingContext2D': ",
    ) as Baseline
    if (baselines.includes(s)) this.#f.state.textBaseline = s
  }
  get direction() {
    return this.#f.state.direction
  }
  set direction(value: Direction) {
    const s = domString(value, "Failed to set the 'direction' property on 'CanvasRenderingContext2D': ")
    if (s === 'ltr' || s === 'rtl' || s === 'inherit') this.#f.state.direction = s === 'inherit' ? 'ltr' : s
  }
  get filter() {
    return this.#f.state.filter
  }
  set filter(value: string) {
    const css = domString(value, "Failed to set the 'filter' property on 'CanvasRenderingContext2D': ")
    const steps = parseFilter(css, this.#f.state.font)
    if (!steps) return
    this.#f.add('filter')
    for (const { name, args } of steps) this.#f.add('filter', args, name)
    this.#f.state.filter = css
  }
  #shadow() {
    const s = this.#f.state
    this.#f.add('shadow', [s.shadowColor, s.shadowBlur, s.shadowOffsetX, s.shadowOffsetY])
  }
  get shadowColor() {
    const v = this.#f.state.shadowColor
    const a = v & 255
    if (a === 255) return `#${(v >>> 8).toString(16).padStart(6, '0')}`
    const short = Math.round((100 * a) / 255) / 100
    const alpha = Math.round(short * 255) === a ? short : Math.round((1000 * a) / 255) / 1000
    return `rgba(${v >>> 24}, ${(v >>> 16) & 255}, ${(v >>> 8) & 255}, ${alpha})`
  }
  set shadowColor(value: string) {
    const v = color(
      domString(value, "Failed to set the 'shadowColor' property on 'CanvasRenderingContext2D': "),
    )
    if (v === undefined) return
    this.#f.state.shadowColor = v
    this.#shadow()
  }
  #shadowNumber(key: 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY', value: number) {
    const v = numeric(value, `Failed to set the '${key}' property on 'CanvasRenderingContext2D': `)
    if (!Number.isFinite(v) || (key === 'shadowBlur' && v < 0)) return
    const limit = 3.4028234663852886e38
    this.#f.state[key] = Math.fround(Math.max(-limit, Math.min(limit, v)))
    this.#shadow()
  }
  get shadowBlur() {
    return this.#f.state.shadowBlur
  }
  set shadowBlur(value: number) {
    this.#shadowNumber('shadowBlur', value)
  }
  get shadowOffsetX() {
    return this.#f.state.shadowOffsetX
  }
  set shadowOffsetX(value: number) {
    this.#shadowNumber('shadowOffsetX', value)
  }
  get shadowOffsetY() {
    return this.#f.state.shadowOffsetY
  }
  set shadowOffsetY(value: number) {
    this.#shadowNumber('shadowOffsetY', value)
  }
  get globalAlpha() {
    return this.#f.state.globalAlpha
  }
  set globalAlpha(value: number) {
    if (Number.isFinite(value) && value >= 0 && value <= 1) {
      this.#f.add('alpha', [value])
      this.#f.state.globalAlpha = value
    }
  }
  get globalCompositeOperation() {
    return this.#f.state.globalCompositeOperation
  }
  set globalCompositeOperation(value: string) {
    const i = modes.indexOf(value)
    if (i >= 0) {
      this.#f.add('blend', [i])
      this.#f.state.globalCompositeOperation = value
    }
  }
  get imageSmoothingQuality() {
    return this.#f.state.imageSmoothingQuality
  }
  set imageSmoothingQuality(value: ImageSmoothingQuality) {
    const quality = domString(
      value,
      "Failed to set the 'imageSmoothingQuality' property on 'CanvasRenderingContext2D': ",
    )
    if (quality === 'low' || quality === 'medium' || quality === 'high')
      this.#f.state.imageSmoothingQuality = quality
  }
  get imageSmoothingEnabled() {
    return this.#f.state.imageSmoothingEnabled
  }
  set imageSmoothingEnabled(value: boolean) {
    value = Boolean(value)
    this.#f.add('smooth', [Number(value)])
    this.#f.state.imageSmoothingEnabled = value
  }
  reset() {
    frames.set(this.canvas, this.#f.resize(this.canvas.width, this.canvas.height))
  }
  save() {
    const f = this.#f
    f.add('save')
    f.stack.push({ ...f.state })
    // napi-rs keeps the applied lengths but clears their serialized getters.
    f.state.letterSpacing = { ...f.state.letterSpacing, raw: '' }
    f.state.wordSpacing = { ...f.state.wordSpacing, raw: '' }
  }
  restore() {
    const state = this.#f.stack.pop()
    if (state) {
      this.#f.add('restore')
      this.#f.state = state
    }
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.#f.add('fillRect', [x, y, w, h, ...this.#f.fill()])
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.#f.add('strokeRect', [x, y, w, h, ...this.#f.stroke()])
  }
  clearRect(x: number, y: number, w: number, h: number) {
    this.#f.add('clearRect', [x, y, w, h])
  }
  beginPath() {
    this.#f.add('beginPath')
    this.#f.pathStarted = false
  }
  protected segment(op: string, args: number[] = []) {
    appendSegment(this.#f, op, args)
  }
  fill(pathOrRule: Path2D | Rule = 'nonzero', rule: Rule = 'nonzero') {
    const path = pathOrRule instanceof Path2D ? pathOrRule : undefined
    applyPath(this.#f, path, 'fill', [...this.#f.fill()], typeof pathOrRule === 'string' ? pathOrRule : rule)
  }
  stroke(path?: Path2D) {
    applyPath(this.#f, path, 'stroke', this.#f.stroke())
  }
  clip(pathOrRule: Path2D | Rule = 'nonzero', rule: Rule = 'nonzero') {
    const path = pathOrRule instanceof Path2D ? pathOrRule : undefined
    applyPath(this.#f, path, 'clip', [], typeof pathOrRule === 'string' ? pathOrRule : rule)
  }
  isPointInPath(x: number, y: number, rule?: Rule): boolean
  isPointInPath(path: Path2D, x: number, y: number, rule?: Rule): boolean
  isPointInPath(first: number | Path2D, second: number, third?: number | Rule, rule: Rule = 'nonzero') {
    if (first instanceof Path2D) return queryPath(this.#f, first, 'inPath', [second, Number(third)], rule)
    return queryPath(
      this.#f,
      undefined,
      'inPath',
      [first, second],
      typeof third === 'string' ? third : 'nonzero',
    )
  }
  isPointInStroke(x: number, y: number): boolean
  isPointInStroke(path: Path2D, x: number, y: number): boolean
  isPointInStroke(first: number | Path2D, second: number, third?: number) {
    const pen = this.#f.pen()
    if (first instanceof Path2D) return queryPath(this.#f, first, 'inStroke', [second, Number(third), ...pen])
    return queryPath(this.#f, undefined, 'inStroke', [first, second, ...pen])
  }
  measureText(text: string): TextMetrics {
    // biome-ignore lint/complexity/noArguments: explicit undefined is converted to text
    return measureText(this, arguments.length, text)
  }
  fillText(text: string, x: number, y: number, maxWidth?: number) {
    // biome-ignore lint/complexity/noArguments: distinguish omitted coordinates
    drawText(this, 'fillText', arguments.length, text, x, y, maxWidth)
  }
  strokeText(text: string, x: number, y: number, maxWidth?: number) {
    // biome-ignore lint/complexity/noArguments: distinguish omitted coordinates
    drawText(this, 'strokeText', arguments.length, text, x, y, maxWidth)
  }
  drawCanvas(source: Canvas, ...args: ImageArgs) {
    return drawCanvas(this, source, args)
  }
  drawImage(source: Image | Canvas, ...args: ImageArgs) {
    return drawImage(this.#f, source, args)
  }
  createImageData(source: ImageData): ImageData
  createImageData(w: number, h: number, settings?: ImageDataSettings): ImageData
  createImageData(w: number | ImageData, h?: number, settings: ImageDataSettings | undefined = undefined) {
    if (w instanceof ImageData) return new ImageData(w.width, w.height, { colorSpace: w.colorSpace })
    const colorSpace = readSpace(settings, this.#f.space, 'createImageData')
    return new ImageData(Math.abs(Math.trunc(w)), Math.abs(Math.trunc(h as number)), { colorSpace })
  }
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings: ImageDataSettings | undefined = undefined,
  ) {
    const args = [x, y, w, h].map(Math.trunc)
    if (!args.every(Number.isFinite) || !args[2] || !args[3]) throw new RangeError('Invalid read rectangle')
    const f = this.#f
    const colorSpace = readSpace(settings, f.space, 'getImageData')
    if (f.empty) return this.createImageData(w, h, { colorSpace })
    if (colorSpace !== f.space) args.push(1)
    const data = render(job(f.w, f.h, f.commands, f.resources, 'raw', undefined, args))
    return new ImageData(
      new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
      Math.abs(args[2]),
      Math.abs(args[3]),
      { colorSpace },
    )
  }
  putImageData(img: ImageData, x: number, y: number, sx = 0, sy = 0, sw = img.width, sh = img.height) {
    const args = [x, y, sx, sy, sw, sh].map(Math.trunc)
    if (!args.every(Number.isFinite) || !img.width || !img.height) return
    if (!img.data.byteLength)
      throw new DOMException(
        "Failed to execute 'putImageData' on 'CanvasRenderingContext2D': The source data has been detached.",
        'InvalidStateError',
      )
    if ((img.colorSpace ?? 'srgb') !== this.#f.space) args.push(1)
    const f = this.#f
    const pixels = Buffer.from(img.data)
    if (
      !f.vector &&
      args.length === 6 &&
      img.width === f.w &&
      img.height === f.h &&
      args[0] === 0 &&
      args[1] === 0 &&
      args[2] === 0 &&
      args[3] === 0 &&
      args[4] === f.w &&
      args[5] === f.h
    ) {
      f.replacePixels(pixels)
      return
    }
    f.add('putImageData', [f.resource(pixels), img.width, img.height, ...args])
  }
}
