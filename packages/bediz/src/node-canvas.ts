import { Readable } from 'node:stream'
import { CanvasElement, SVGCanvas } from './canvas/canvas.js'
import { SvgExportFlag } from './canvas/frame.js'
import type { ImageMime } from './export/encode.js'
import { ImageData } from './image/assets.js'
import type { PngEncodeOptions } from './native/binding.js'

export { DOMMatrix, DOMPoint, DOMRect } from '../vendor/geometry.cjs'
export { CanvasRenderingContext2D, CanvasRenderingContext2D as Context2d } from './canvas/context.js'
export { Path2D } from './canvas/path.js'
export type { IGlobalFonts } from './canvas/types.js'
export { PDFDocument } from './export/pdf.js'
export { Image, ImageData, loadImage } from './image/assets.js'
export { deregisterAllFonts, GlobalFonts, registerFont } from './text/fonts.js'
export { CanvasElement, SVGCanvas }

export interface PngConfig {
  compressionLevel?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  filters?: number
  resolution?: number
  palette?: Uint8ClampedArray
  backgroundIndex?: number
}

export interface JpegConfig {
  /** Fractional quality, defaulting to 0.75. */
  quality?: number
  progressive?: boolean
  chromaSubsampling?: boolean
}

type Callback<T> = (err: Error | null, result: T) => void
type Mime = ImageMime | 'raw'
type Options = number | (PngConfig & JpegConfig)

// Keep the engine's canvas identity for drawImage, createPattern and ctx.canvas.
export type Canvas = {
  createPNGStream(config?: PngConfig): PNGStream
  createJPEGStream(config?: JpegConfig): JPEGStream
  toBuffer(mime?: 'image/png', config?: PngConfig): Buffer
  toBuffer(mime: 'image/jpeg' | 'image/webp', config?: JpegConfig | number): Buffer
  toBuffer(mime: 'raw' | 'image/gif' | 'image/avif'): Buffer
  toBuffer(callback: Callback<Buffer>, mime?: 'image/png', config?: PngConfig): void
  toBuffer(callback: Callback<Buffer>, mime: 'image/jpeg' | 'image/webp', config?: JpegConfig | number): void
  toBuffer(callback: Callback<Buffer>, mime: 'raw' | 'image/gif' | 'image/avif'): void
  toDataURL(callback: Callback<string>): void
  toDataURL(mime: ImageMime, callback: Callback<string>): void
  toDataURL(mime: 'image/jpeg' | 'image/webp', quality: number, callback: Callback<string>): void
} & CanvasElement

function pngOptions(config?: Options) {
  if (!config || typeof config !== 'object') return
  const { resolution, compressionLevel, filters } = config
  const options: PngEncodeOptions = {}
  if (typeof resolution === 'number') options.resolution = resolution
  if (typeof compressionLevel === 'number') options.compressionLevel = compressionLevel
  if (typeof filters === 'number') options.filters = filters
  return Object.keys(options).length ? options : undefined
}

function quality(mime: ImageMime, config?: Options) {
  if (mime === 'image/jpeg' || mime === 'image/webp')
    return typeof config === 'number' ? config : (config?.quality ?? 0.75)
}

function options(mime: ImageMime, config?: Options) {
  if (mime === 'image/png') return pngOptions(config)
  const q = quality(mime, config)
  return q === undefined ? undefined : Math.round(q * 100)
}

class ImageStream extends Readable {
  #start?: () => Promise<Buffer>
  constructor(start: () => Promise<Buffer>) {
    super()
    this.#start = start
  }
  _read() {
    const start = this.#start
    if (!start) return
    this.#start = undefined
    start().then(
      (bytes) => {
        this.push(bytes)
        this.push(null)
      },
      (err) => this.destroy(err),
    )
  }
}

export class PNGStream extends ImageStream {
  constructor(canvas: CanvasElement, config?: PngConfig) {
    super(() => canvas.encode('png', pngOptions(config)))
  }
}

export class JPEGStream extends ImageStream {
  constructor(canvas: CanvasElement, config?: JpegConfig) {
    const q = Math.round((config?.quality ?? 0.75) * 100)
    super(() => canvas.encode('jpeg', q))
  }
}

const formats = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
} as const

type Handler<T> = (error: Error | null, result?: T) => void

function deliver<T>(promise: Promise<T>, callback: Handler<T>) {
  promise.then(
    (result) => callback(null, result),
    (error) => callback(error),
  )
}

const methods = {
  createPNGStream(this: CanvasElement, config?: PngConfig) {
    return new PNGStream(this, config)
  },
  createJPEGStream(this: CanvasElement, config?: JpegConfig) {
    return new JPEGStream(this, config)
  },
  toBuffer(
    this: CanvasElement,
    first: Mime | Handler<Buffer> = 'image/png',
    second?: Mime | Options,
    config?: Options,
  ) {
    if (typeof first !== 'function') {
      if (first === 'raw') return this.data()
      return CanvasElement.prototype.toBuffer.call(
        this,
        first,
        options(first, typeof second === 'string' ? undefined : second),
      )
    }
    const mime = typeof second === 'string' ? second : 'image/png'
    if (mime === 'raw') {
      let bytes: Buffer
      try {
        bytes = this.data()
      } catch (err) {
        first(err as Error)
        return
      }
      first(null, bytes)
      return
    }
    if (!Object.hasOwn(formats, mime)) {
      first(new TypeError(`Unsupported MIME type "${mime}". Supported: ${Object.keys(formats).join(', ')}`))
      return
    }
    deliver(this.encode(formats[mime], options(mime, config)), first)
  },
  toDataURL(
    this: CanvasElement,
    first: ImageMime | Handler<string> = 'image/png',
    second?: Options | Handler<string>,
    third?: Handler<string>,
  ) {
    if (typeof first === 'function') return deliver(this.toDataURLAsync('image/png'), first)
    const callback = typeof second === 'function' ? second : third
    const q = quality(first, typeof second === 'function' ? undefined : second)
    if (callback) return deliver(this.toDataURLAsync(first, q), callback)
    return CanvasElement.prototype.toDataURL.call(this, first, q)
  },
}

// Add methods only to raster canvases created through this entry.
export const Canvas = new Proxy(CanvasElement, {
  construct(target, args) {
    const canvas = Reflect.construct(target, args)
    return canvas instanceof SVGCanvas ? canvas : Object.assign(canvas, methods)
  },
}) as {
  new (width: number, height: number): Canvas
  new (width: number, height: number, flag: SvgExportFlag): SVGCanvas
  prototype: CanvasElement
}

export function createCanvas(width: number, height: number, type: 'svg'): SVGCanvas
export function createCanvas(width: number, height: number, type?: 'image'): Canvas
export function createCanvas(width: number, height: number, type?: string) {
  if (type === 'svg') return new SVGCanvas(width, height, SvgExportFlag.NoPrettyXML)
  if (type === 'pdf')
    throw new Error('createCanvas with type "pdf" is not supported. Use PDFDocument instead.')
  if (type != null && type !== 'image')
    throw new TypeError(`createCanvas: unknown type "${type}". Supported types: "image", "svg".`)
  return new Canvas(width, height)
}

export function createImageData(width: number, height: number): ImageData
export function createImageData(data: Uint8ClampedArray, width: number, height?: number): ImageData
export function createImageData(first: number | Uint8ClampedArray, second: number, height?: number) {
  return typeof first === 'number'
    ? new ImageData(first, second)
    : new ImageData(first, second, height ?? undefined)
}
