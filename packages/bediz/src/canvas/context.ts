import { DOMMatrix, type DOMMatrixInit } from '../../vendor/geometry.cjs'
import { color } from '../css/color.js'
import { parseFilter } from '../css/filter.js'
import type { Image } from '../image/assets.js'
import {
  checkPixelFormat,
  createPrefix,
  type Float16Pixels,
  getPrefix,
  ImageData,
  type ImageDataArray,
  type ImageDataSettings,
  makePixels,
  pixelBytes,
  pixelLong,
  pixelSettings,
  putPrefix,
} from '../image/pixels.js'
import { job, readFrame, render } from '../native/binding.js'
import { type CanvasFontStretch, stretches, variationSettings } from '../text/face.js'
import { type TextSettings, updateSettings } from '../text/features.js'
import { parseFont } from '../text/fonts.js'
import { type Align, type Baseline, baselines, type Direction, type TextMetrics } from '../text/measure.js'
import { refit, spacing } from '../text/spacing.js'
import type { Canvas } from './canvas.js'
import { drawCanvas, drawImage, type ImageArgs } from './draw-image.js'
import { appendSegment, applyPath, queryPath } from './draw-path.js'
import { drawText, measureText } from './draw-text.js'
import {
  type Antialias,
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
import { domString, invalid, matrixArgs, numeric, requireArgs } from './webidl.js'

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
] as const

// The native blend table includes clear, which the typed Canvas API omits.
export type GlobalCompositeOperation = Exclude<(typeof modes)[number], 'clear'>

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
  isContextLost() {
    return false
  }
  getContextAttributes() {
    return {
      alpha: this.#f.alpha,
      colorSpace: this.#f.space,
      colorType: this.#f.colorType,
      desynchronized: this.#f.desynchronized,
      toneMapping: { mode: 'standard' as const },
      willReadFrequently: this.#f.willReadFrequently,
    }
  }
  get fillStyle() {
    return this.#f.state.fillStyle
  }
  set fillStyle(value: Style) {
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) this.#f.state.fillStyle = value
    else if (typeof value === 'string') {
      const rgba = color(value, this.#f.space === 'display-p3')
      if (rgba !== undefined) Object.assign(this.#f.state, { fillStyle: value, rgba })
    }
  }
  get strokeStyle() {
    return this.#f.state.strokeStyle
  }
  set strokeStyle(value: Style) {
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) this.#f.state.strokeStyle = value
    else if (typeof value === 'string') {
      const strokeRgba = color(value, this.#f.space === 'display-p3')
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
  createPattern(
    source: Canvas | Image | ImageData<ImageDataArray>,
    repetition: Repetition,
  ): CanvasPattern | null {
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
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'transform' on 'CanvasRenderingContext2D': ", arguments.length, 6)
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
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'translate' on 'CanvasRenderingContext2D': ", arguments.length, 2)
    const [a, b, c, d] = this.#f.state.matrix
    if (a * d !== b * c) this.transform(1, 0, 0, 1, x, y)
  }
  scale(x: number, y: number) {
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'scale' on 'CanvasRenderingContext2D': ", arguments.length, 2)
    this.transform(x, 0, 0, y, 0, 0)
  }
  rotate(angle: number) {
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'rotate' on 'CanvasRenderingContext2D': ", arguments.length, 1)
    const s = Math.sin(angle),
      c = Math.cos(angle)
    this.transform(c, s, -s, c, 0, 0)
  }
  get font() {
    const { css, settings } = this.#f.state.font
    return settings.fontVariantCaps === 'small-caps' ? css.replace(/\S+px /, 'small-caps $&') : css
  }
  set font(value: string) {
    const font = parseFont(
      domString(value, "Failed to set the 'font' property on 'CanvasRenderingContext2D': "),
      this.#f.state.font.settings,
    )
    if (!font) return
    font.variations = this.#f.state.font.variations
    font.adjust = this.#f.state.font.adjust
    this.#f.state.font = font
    this.#refitSpacing()
  }
  #setText(key: keyof TextSettings, value: string) {
    const css = domString(value, `Failed to set the '${key}' property on 'CanvasRenderingContext2D': `)
    const font = this.#f.state.font
    const settings = updateSettings(font.settings, key, css)
    if (settings) this.#f.state.font = { ...font, settings }
  }
  get fontKerning() {
    return this.#f.state.font.settings.fontKerning
  }
  set fontKerning(value: TextSettings['fontKerning']) {
    this.#setText('fontKerning', value)
  }
  get fontVariantCaps() {
    return this.#f.state.font.settings.fontVariantCaps
  }
  set fontVariantCaps(value: TextSettings['fontVariantCaps']) {
    this.#setText('fontVariantCaps', value)
  }
  get fontVariantLigatures() {
    return this.#f.state.font.settings.fontVariantLigatures
  }
  set fontVariantLigatures(value: TextSettings['fontVariantLigatures']) {
    this.#setText('fontVariantLigatures', value)
  }
  get fontVariantNumeric() {
    return this.#f.state.font.settings.fontVariantNumeric
  }
  set fontVariantNumeric(value: TextSettings['fontVariantNumeric']) {
    this.#setText('fontVariantNumeric', value)
  }
  get fontVariantPosition() {
    return this.#f.state.font.settings.fontVariantPosition
  }
  set fontVariantPosition(value: TextSettings['fontVariantPosition']) {
    this.#setText('fontVariantPosition', value)
  }
  get fontOpticalSizing() {
    return this.#f.state.font.settings.fontOpticalSizing
  }
  set fontOpticalSizing(value: TextSettings['fontOpticalSizing']) {
    this.#setText('fontOpticalSizing', value)
  }
  get fontFeatureSettings() {
    return this.#f.state.font.settings.fontFeatureSettings.css
  }
  set fontFeatureSettings(value: string) {
    this.#setText('fontFeatureSettings', value)
  }
  get textRendering() {
    return this.#f.state.font.settings.textRendering
  }
  set textRendering(value: TextSettings['textRendering']) {
    this.#setText('textRendering', value)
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
    this.#setText('language', lang)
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
    return this.#f.state.globalCompositeOperation as GlobalCompositeOperation
  }
  set globalCompositeOperation(value: GlobalCompositeOperation) {
    const i = modes.indexOf(value)
    if (i >= 0) {
      this.#f.add('blend', [i])
      this.#f.state.globalCompositeOperation = value
    }
  }
  get antialias() {
    return this.#f.state.antialias
  }
  set antialias(value: Antialias) {
    const mode = domString(value, "Failed to set the 'antialias' property on 'CanvasRenderingContext2D': ")
    if (mode !== 'default' && mode !== 'gray' && mode !== 'subpixel' && mode !== 'none') return
    const f = this.#f
    if ((mode === 'none') !== (f.state.antialias === 'none')) f.add('antialias', [Number(mode !== 'none')])
    f.state.antialias = mode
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
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'fillRect' on 'CanvasRenderingContext2D': ", arguments.length, 4)
    this.#f.add('fillRect', [x, y, w, h, ...this.#f.fill()])
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'strokeRect' on 'CanvasRenderingContext2D': ", arguments.length, 4)
    this.#f.add('strokeRect', [x, y, w, h, ...this.#f.stroke()])
  }
  clearRect(x: number, y: number, w: number, h: number) {
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'clearRect' on 'CanvasRenderingContext2D': ", arguments.length, 4)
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
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'isPointInPath' on 'CanvasRenderingContext2D': ", arguments.length, 2)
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
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
    requireArgs("Failed to execute 'isPointInStroke' on 'CanvasRenderingContext2D': ", arguments.length, 2)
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
  createImageData(
    w: number,
    h: number,
    settings?: ImageDataSettings & { pixelFormat?: 'rgba-unorm8' },
  ): ImageData
  createImageData(
    w: number,
    h: number,
    settings: ImageDataSettings & { pixelFormat: 'rgba-float16' },
  ): ImageData<Float16Pixels>
  createImageData(
    w: number,
    h: number,
    settings: ImageDataSettings & { pixelFormat: 'rgba-float32' },
  ): ImageData<Float32Array>
  createImageData(w: number, h: number, settings?: ImageDataSettings): ImageData<ImageDataArray>
  createImageData<T extends ImageDataArray>(source: ImageData<T>): ImageData<T>
  createImageData(
    w: number | ImageData<ImageDataArray>,
    h: number | undefined = undefined,
    settings?: ImageDataSettings,
  ) {
    // biome-ignore lint/complexity/noArguments: Explicit undefined selects the dimensions overload.
    const count = arguments.length
    if (!count) invalid(createPrefix, '1 argument required, but only 0 present.')
    if (count === 1) {
      if (!(w instanceof ImageData)) return invalid(createPrefix, "parameter 1 is not of type 'ImageData'.")
      return makePixels(w.width, w.height, { pixelFormat: w.pixelFormat, colorSpace: w.colorSpace })
    }
    const width = Math.abs(pixelLong(w, createPrefix))
    const height = Math.abs(pixelLong(h, createPrefix))
    return makePixels(width, height, pixelSettings(settings, this.#f.space, createPrefix))
  }
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings?: ImageDataSettings & { pixelFormat?: 'rgba-unorm8' },
  ): ImageData
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings: ImageDataSettings & { pixelFormat: 'rgba-float16' },
  ): ImageData<Float16Pixels>
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings: ImageDataSettings & { pixelFormat: 'rgba-float32' },
  ): ImageData<Float32Array>
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings?: ImageDataSettings,
  ): ImageData<ImageDataArray>
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
    settings: ImageDataSettings | undefined = undefined,
  ) {
    // biome-ignore lint/complexity/noArguments: Web IDL checks the original argument count
    requireArgs(getPrefix, arguments.length, 4)
    const frame = this.#f
    // Exact equality with the validated canvas dimensions also guarantees
    // integer arguments in range. Keep coercion and settings in Web IDL order
    // for other reads, including objects that can resize the canvas.
    if (
      settings === undefined &&
      x === 0 &&
      y === 0 &&
      w === frame.w &&
      h === frame.h &&
      w > 0 &&
      h > 0 &&
      frame.colorType === 'unorm8' &&
      frame.commands.length
    ) {
      const bytes = readFrame(w, h, frame.commands, frame.resources)
      return makePixels(w, h, { colorSpace: frame.space, pixelFormat: 'rgba-unorm8' }, bytes)
    }
    return this.#readImageData(x, y, w, h, settings)
  }
  #readImageData(x: number, y: number, w: number, h: number, settings?: ImageDataSettings) {
    const args = [x, y, w, h].map((n) => pixelLong(n, getPrefix))
    const options = pixelSettings(settings, this.#f.space, getPrefix)
    const width = Math.abs(args[2])
    const height = Math.abs(args[3])
    if (!width || !height)
      throw new DOMException(`${getPrefix}The source ${!width ? 'width' : 'height'} is 0.`, 'IndexSizeError')
    checkPixelFormat(options.pixelFormat, getPrefix)
    const f = this.#f
    if (f.empty || !f.commands.length) return makePixels(width, height, options)
    if (f.colorType === 'float16') {
      const size = options.pixelFormat === 'rgba-float32' ? 4 : options.pixelFormat === 'rgba-float16' ? 2 : 1
      args.push(Number(options.colorSpace !== f.space), size)
    } else if (options.colorSpace !== f.space) args.push(1)
    const data = render(job(f.w, f.h, f.commands, f.resources, 'raw', undefined, args))
    return makePixels(width, height, options, data)
  }
  putImageData(img: ImageData<ImageDataArray>, x: number, y: number): void
  putImageData(
    img: ImageData<ImageDataArray>,
    x: number,
    y: number,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void
  putImageData(img: ImageData<ImageDataArray>, x: number, y: number, ...dirty: number[]) {
    // biome-ignore lint/complexity/noArguments: The overload requires either three or at least seven arguments.
    requireArgs(putPrefix, arguments.length, 3)
    if (dirty.length && dirty.length < 4) invalid(putPrefix, 'Overload resolution failed.')
    if (!(img instanceof ImageData)) invalid(putPrefix, "parameter 1 is not of type 'ImageData'.")
    const args = [pixelLong(x, putPrefix), pixelLong(y, putPrefix)]
    if (!dirty.length) args.push(0, 0, img.width, img.height)
    else for (let i = 0; i < 4; i++) args.push(pixelLong(dirty[i], putPrefix))
    if (!img.width || !img.height) return
    if (!img.data.byteLength)
      throw new DOMException(`${putPrefix}The source data has been detached.`, 'InvalidStateError')
    if (img.colorSpace !== this.#f.space) args.push(1)
    const f = this.#f
    const pixels = pixelBytes(img.data, f.colorType === 'float16')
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
