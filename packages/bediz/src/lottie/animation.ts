import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isUint8Array } from 'node:util/types'
import { Canvas } from '../canvas/canvas.js'
import { CanvasRenderingContext2D } from '../canvas/context.js'
import { frame } from '../canvas/frame.js'
import { numberExpected } from '../export/encode.js'
import { Assets } from './assets.js'
import { layers, viewport } from './layers.js'
import { type Item, items, num, object } from './properties.js'

export interface LottieAnimationOptions {
  /** Directory containing referenced image and font files. */
  resourcePath?: string
}

export interface LottieRenderRect {
  x: number
  y: number
  width: number
  height: number
}

function invalid(message: string): never {
  throw Object.assign(new Error(message), { code: 'InvalidArg' })
}

function number(value: number, field?: string) {
  if (typeof value === 'number') return value
  if (field && value === undefined) invalid(`Missing field \`${field}\``)
  const error = numberExpected(value, 'f64')
  if (field) error.message += ` on LottieRenderRect.${field}`
  throw error
}

function string(value: unknown, field = '') {
  if (typeof value === 'string') return value
  const type = value === null ? 'Null' : typeof value
  const name = type[0].toUpperCase() + type.slice(1)
  throw Object.assign(
    new Error(`Failed to convert JavaScript value \`${name} ${value} \` into rust type \`String\`${field}`),
    { code: 'StringExpected' },
  )
}

export class LottieAnimation {
  readonly #layers: Item[]
  readonly #assets: Assets
  readonly #width: number
  readonly #height: number
  readonly #fps: number
  readonly #in: number
  readonly #out: number
  readonly #version: string
  // Before the first seek, the reference paints initial property values.
  #time = -Infinity

  /** Use loadFromData or loadFromFile to create an animation. */
  constructor(data?: string | Buffer, options?: LottieAnimationOptions) {
    if (data === undefined) throw new Error('Class contains no `constructor`, can not new it!')
    const path = options?.resourcePath
    if (path != null) string(path, ' on LottieAnimationOptions.resourcePath')
    const error = 'Failed to load Lottie animation from data'
    let doc: Item
    try {
      const json = typeof data === 'string' ? data : Buffer.from(data).toString('utf8')
      doc = object(JSON.parse(json.replace(/^\uFEFF/, '')))
    } catch {
      invalid(error)
    }
    this.#width = Math.fround(num(doc.w))
    this.#height = Math.fround(num(doc.h))
    this.#fps = Math.fround(num(doc.fr))
    if (![this.width, this.height, this.fps].every((v) => Number.isFinite(v) && v > 0)) invalid(error)
    this.#in = Math.fround(num(doc.ip))
    this.#out = Math.max(this.#in, Math.fround(num(doc.op, 3.4028234663852886e38)))
    this.#version = typeof doc.v === 'string' ? doc.v : ''
    this.#layers = items(doc.layers)
    this.#assets = new Assets(doc, path)
  }

  static loadFromData(data: string | Buffer, options?: LottieAnimationOptions) {
    if (typeof data !== 'string' && !isUint8Array(data))
      invalid('Value is none of these types `String`, `TypedArray<u8>`, ')
    return new LottieAnimation(data, options)
  }

  static loadFromFile(path: string) {
    string(path)
    try {
      return new LottieAnimation(readFileSync(path), { resourcePath: dirname(path) })
    } catch {
      invalid(`Failed to load Lottie animation from file: ${path}`)
    }
  }

  get width() {
    return this.#width
  }
  get height() {
    return this.#height
  }
  get fps() {
    return this.#fps
  }
  get inPoint() {
    return this.#in
  }
  get outPoint() {
    return this.#out
  }
  get version() {
    return this.#version
  }
  get duration() {
    return Math.fround(Math.fround(this.#out - this.#in) / this.#fps)
  }
  get frames() {
    return this.duration * this.#fps
  }

  /** Seek to a normalized position between 0 and 1. */
  seek(t: number) {
    this.seekFrame(number(t) * (this.#out - this.#in))
  }

  /** Frame offsets are relative to the in-point and can be fractional. */
  seekFrame(frame: number) {
    // Layer out-points are exclusive. Keep the last visible frame at t = 1.
    const end = this.#out - Math.max(1e-7, Math.abs(this.#out) * 1e-8)
    this.#time = Math.max(this.#in, Math.min(end, this.#in + (number(frame) || 0)))
  }

  seekTime(seconds: number) {
    this.seekFrame(number(seconds) * this.#fps)
  }

  /** Fit the composition into a destination rectangle, preserving its aspect ratio. */
  render(ctx: CanvasRenderingContext2D, dst?: LottieRenderRect) {
    if (!(ctx instanceof CanvasRenderingContext2D))
      invalid('Failed to recover `CanvasRenderingContext2D` type from napi value')
    const dest = frame(ctx.canvas)
    const { width: w, height: h } = this
    let x = 0
    let y = 0
    let scale = 1
    if (dst != null) {
      x = number(dst.x, 'x')
      y = number(dst.y, 'y')
      const width = number(dst.width, 'width')
      const height = number(dst.height, 'height')
      scale = Math.min(width / w, height / h)
      x += (width - w * scale) / 2
      y += (height - h * scale) / 2
    }
    if (dest.empty || !this.#layers.length || scale <= 0 || ![x, y, scale].every(Number.isFinite)) return

    // Record independently so a caller's path, transform, paint and clip
    // cannot leak into the animation. Simple vector frames replay directly.
    const picture = new Canvas(dest.w, dest.h)
    const target = picture.getContext('2d', { colorSpace: dest.space })
    if (dest.state.clipped) frame(picture).replacePixels(dest.pixels('render'))
    // Clip once at device-pixel boundaries to avoid multiplying coverage
    // twice when a shape touches the edge of a scaled composition.
    const left = Math.round(x)
    const top = Math.round(y)
    const right = Math.round(x + w * scale)
    const bottom = Math.round(y + h * scale)
    if (left > 0 || top > 0 || right < dest.w || bottom < dest.h) {
      target.translate(left, top)
      viewport(target, right - left, bottom - top)
    }
    target.setTransform(scale, 0, 0, scale, x, y)
    layers(target, this.#layers, this.#time, this.#assets, this.fps, w, h)
    if (dest.state.clipped) {
      dest.replacePixels(frame(picture).pixels('render'))
      return
    }
    ctx.save()
    try {
      ctx.resetTransform()
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.shadowColor = 'transparent'
      ctx.filter = 'none'
      ctx.antialias = 'default'
      ctx.drawCanvas(picture, 0, 0)
    } finally {
      ctx.restore()
    }
  }
}
