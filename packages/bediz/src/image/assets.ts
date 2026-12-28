import { job, render } from '../native/binding.js'
import { getTextRenderer, type TextRenderer } from '../text/fonts.js'
import { type ImageSource, imageBytes, type LoadImageOptions, resolveSource } from './load.js'
import { svgMetadata } from './svg-document.js'
import { prepareSvg } from './svg-text.js'

export type { LoadImageOptions } from './load.js'
export type ColorSpace = 'srgb' | 'display-p3'
export {
  ImageData,
  type ImageDataArray,
  type ImageDataPixelFormat,
  type ImageDataSettings,
} from './pixels.js'
export type Bitmap = { width: number; height: number; data: Buffer; colorSpace?: ColorSpace | 'icc-p3' }
// Each immutable buffer has at most one opposite gamut. Convert before
// building smaller levels so the original and converted caches stay separate.
let converted = new WeakMap<Buffer, Bitmap>()
export function inSpace(bitmap: Bitmap, target: ColorSpace): Bitmap {
  const { width, height, colorSpace = 'srgb' } = bitmap
  if ((colorSpace === 'srgb') === (target === 'srgb')) return bitmap
  const { data } = bitmap
  const cached = converted.get(data)
  if (cached) return cached
  const args = [
    0,
    width,
    height,
    colorSpace === 'icc-p3' ? 2 : Number(colorSpace === 'display-p3'),
    Number(target === 'display-p3'),
  ]
  const pixels = render(job(width, height, [{ op: 'convert', args, text: '' }], [data], 'convert'))
  const result = { width, height, data: pixels, colorSpace: target }
  if (pixels.length <= 4 * 1024 * 1024) converted.set(data, result)
  return result
}

// A level belongs to one immutable bitmap, even when the full-size pixels
// are discarded after a thumbnail draw and later decoded again.
const privatePixels = new WeakMap<Bitmap, Buffer>()
let levels = new WeakMap<Bitmap, { key: string; bitmap: Bitmap }>()
// Keep one unaliased allocation per isolate, bounded even for very large
// sources. The next owner overwrites every byte before using the buffer.
let spare: Buffer | undefined
function takeBuffer(length: number) {
  if (spare?.length !== length) return
  const result = spare
  spare = undefined
  return result
}

function recycle(buffer: Buffer) {
  if (buffer.length <= 8 * 1024 * 1024) spare = buffer
}

export function imageLevel(
  source: Bitmap,
  x: number,
  y: number,
  w: number,
  h: number,
  sx: number,
  sy: number,
  smooth: boolean,
  aligned: boolean,
): Bitmap | null {
  const targetW = Math.round(w * Math.abs(sx))
  const targetH = Math.round(h * Math.abs(sy))
  if (!targetW || !targetH) return null
  if (!smooth || targetW > Math.ceil(w / 2) || targetH > Math.ceil(h / 2)) return source
  let width = w,
    height = h,
    depth = 0
  while (width > 1 || height > 1) {
    const nextW = Math.ceil(width / 2),
      nextH = Math.ceil(height / 2)
    if (nextW < targetW || nextH < targetH) break
    width = nextW
    height = nextH
    depth++
  }
  if (!depth) return source
  // When destination pixel centers are known, fold the last linear pass into
  // the reusable source bitmap. Fractional and rotated draws keep the level.
  if (aligned && w % 2 ** depth === 0 && h % 2 ** depth === 0) {
    width = targetW
    height = targetH
  }
  const key = [x, y, w, h, depth, width, height].join(',')
  const cached = levels.get(source)
  if (cached?.key === key) return cached.bitmap
  const args = [0, source.width, source.height, x, y, w, h, depth]
  const pixels = privatePixels.get(source)
  const data = render(
    job(width, height, [{ op: 'reduce', args, text: '' }], [pixels ?? source.data], 'reduce'),
  )
  if (pixels) {
    privatePixels.delete(source)
    recycle(pixels)
  }
  const bitmap = { width, height, data }
  if (data.length <= 4 * 1024 * 1024) levels.set(source, { key, bitmap })
  return bitmap
}

export type SvgSource = {
  colorSpace: ColorSpace
  renderer: TextRenderer
  data: Buffer
  width: number
  height: number
  viewport?: { w: number; h: number; width: number; height: number }
}
let tiles = new WeakMap<SvgSource, { data: Map<string, Bitmap>; bytes: number }>()

// Repeated loads can share private pixels and mip levels, never Image state.
// The key is a private snapshot, since callers can rewrite their input.
let lastPng: { encoded: Buffer; bitmap: Bitmap } | undefined

export function clearImageCaches() {
  lastPng = undefined
  spare = undefined
  levels = new WeakMap()
  converted = new WeakMap()
  tiles = new WeakMap()
}

type ImageState = {
  svg?: SvgSource
  bitmap?: Bitmap
  complete: boolean
  svgError?: boolean
  broken: boolean
  src: Uint8Array | string | null
  pending?: Promise<void>
  colorSpace: ColorSpace
  width?: number
  height?: number
}
export const images = new WeakMap<Image, ImageState>()

function svgSize(data: Buffer, w: number, h: number, renderer: TextRenderer) {
  const size = svgMetadata(data, w, h, 'svgSize', renderer)
  return { width: size.readUInt32BE(0), height: size.readUInt32BE(4) }
}

export function svgViewport(source: SvgSource, w: number, h: number) {
  if (source.viewport?.w !== w || source.viewport.h !== h)
    source.viewport = { w, h, ...svgSize(source.data, w, h, source.renderer) }
  return source.viewport
}

// The SVG viewport resolves percentages. The output can be a scaled image
// or an unscaled window into a large pattern, even at the same dimensions.
export function svgTile(
  source: SvgSource,
  vw: number,
  vh: number,
  width: number,
  height: number,
  scale: boolean,
) {
  if (width * height > 32000000 || width > 32768 || height > 32768)
    throw new RangeError('SVG tile exceeds the surface limit')
  const key = `${vw}/${vh}/${width}/${height}/${+scale}`
  let cache = tiles.get(source)
  const cached = cache?.data.get(key)
  if (cached) return cached
  const command = { op: 'svgTile', args: [vw, vh, +scale], text: '' }
  const data = render(job(width, height, [command], [source.data], 'svgTile'))
  const tile = inSpace({ width, height, data }, source.colorSpace)
  const limit = 4 * 1024 * 1024
  if (data.length <= limit) {
    if (!cache || cache.bytes + data.length > limit || cache.data.size >= 32) {
      cache = { data: new Map(), bytes: 0 }
      tiles.set(source, cache)
    }
    cache.data.set(key, tile)
    cache.bytes += data.length
  }
  return tile
}

function svgBytes(bytes: Uint8Array) {
  let i = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0
  while (bytes[i] === 32 || bytes[i] === 9 || bytes[i] === 10 || bytes[i] === 13) i++
  return bytes[i] === 60
}

// Only a private, unpooled decode result can be released after reduction.
// A pattern, a full-size draw or a second scale permanently pins its pixels.
function shrinkableBitmap(width: number, height: number, pixels: Buffer, storage: Buffer): Bitmap {
  let pinned = false
  const bitmap: Bitmap = {
    width,
    height,
    get data() {
      if (!pinned) {
        const original = privatePixels.get(bitmap)
        if (original) {
          privatePixels.delete(bitmap)
          if (storage !== lastPng?.encoded) recycle(storage)
          storage = original
        } else storage = render(job(1, 1, [], [storage], 'decode'))
        pinned = true
      }
      return storage
    },
  }
  privatePixels.set(bitmap, pixels)
  return bitmap
}

function decodeBitmap(bytes: Uint8Array): Bitmap {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // A private PNG output may be shared read-only with the encoder worker.
  // Treat header dimensions only as an allocation hint. Blood checks the
  // decoded byte count before writing, including on reuse.
  const png =
    data.buffer instanceof ArrayBuffer &&
    data.length >= 24 &&
    data.readUInt32BE(0) === 0x89504e47 &&
    data.readUInt32BE(4) === 0x0d0a1a0a
  const length = png ? data.readUInt32BE(16) * data.readUInt32BE(20) * 4 : 0
  const cacheable = png && length >= 16384 && length <= 4 * 1024 * 1024 && data.length <= 256 * 1024
  if (cacheable && lastPng?.encoded.equals(data)) return lastPng.bitmap
  let target = takeBuffer(length)
  if (!target && length >= 16384 && length < 1024 * 1024) {
    target = Buffer.from(new SharedArrayBuffer(length))
  }
  const request = target ? job(1, 1, [], [data, target], 'decodeInto') : job(1, 1, [], [data], 'decode')
  const pixels = render(request)
  const size = request.resources[1]
  const width = size.readUInt32BE(0)
  const height = size.readUInt32BE(4)
  // Keep a snapshot only for large, compact PNGs. Shared input may change
  // between decoding and copying, so it must keep the original pixels.
  const shrink = pixels.length >= 1024 * 1024 && data.length <= pixels.length / 4 && png && !size[8]
  const keep = cacheable && pixels.length === length
  const bitmap: Bitmap = {
    width,
    height,
    data: pixels,
    colorSpace: size[8] === 2 ? 'icc-p3' : size[8] === 1 ? 'display-p3' : 'srgb',
  }
  if (shrink || keep) {
    const encoded = takeBuffer(data.length) ?? Buffer.allocUnsafeSlow(data.length)
    encoded.set(data)
    const result = shrink ? shrinkableBitmap(width, height, pixels, encoded) : bitmap
    if (keep) lastPng = { encoded, bitmap: result }
    return result
  }
  return bitmap
}

async function decodeSource(image: Image, state: ImageState, source: string | Uint8Array) {
  try {
    const data = typeof source === 'string' ? await imageBytes(source) : source
    if (images.get(image) !== state) return
    if (svgBytes(data)) {
      state.svgError = true
      const svg = Buffer.from(data)
      const copy = prepareSvg(svg)
      const renderer = getTextRenderer()
      state.svg = { data: copy, renderer, colorSpace: state.colorSpace, ...svgSize(copy, 300, 150, renderer) }
      state.svgError = false
      image.width = state.width ?? state.svg.width
      image.height = state.height ?? state.svg.height
    } else {
      state.bitmap = decodeBitmap(data)
      image.width = state.bitmap.width
      image.height = state.bitmap.height
    }
  } catch {
    // A failed Buffer is still pending until the error event.
  }
  await Promise.resolve()
  if (images.get(image) !== state) return
  state.complete = true
  state.broken = !state.bitmap && !state.svg
  if (!state.broken) image.onload?.()
  else image.onerror?.(new Event('error'))
}

export class Image {
  alt = ''
  onload?: () => void
  onerror?: (event: Event) => void
  width: number
  height: number

  constructor(width?: number, height?: number, attrs?: { colorSpace?: ColorSpace }) {
    this.width = width ?? 0
    this.height = height ?? 0
    const requested = typeof attrs === 'string' ? attrs : attrs?.colorSpace
    const colorSpace = requested === 'display-p3' ? 'display-p3' : 'srgb'
    images.set(this, { src: null, complete: true, broken: false, colorSpace, width, height })
  }
  get naturalWidth() {
    const state = images.get(this)
    return state?.svg?.width ?? state?.bitmap?.width ?? 0
  }
  get naturalHeight() {
    const state = images.get(this)
    return state?.svg?.height ?? state?.bitmap?.height ?? 0
  }
  get complete() {
    return images.get(this)?.complete ?? false
  }
  get currentSrc() {
    const state = images.get(this)
    return state?.complete && (state.bitmap || state.svg)
      ? typeof state.src === 'string'
        ? state.src
        : '[Buffer]'
      : null
  }
  get src(): Uint8Array | string {
    // The reference declares a non-null source but returns null until first assignment.
    return images.get(this)?.src as Uint8Array | string
  }
  set src(source: Uint8Array | string) {
    if (typeof source !== 'string' && !(source instanceof Uint8Array))
      throw new TypeError('Invalid image source')
    const previous = images.get(this)
    if (!previous) throw new TypeError('Illegal invocation')
    const { width, height, colorSpace } = previous
    const state: ImageState = {
      width,
      height,
      colorSpace,
      src: source,
      complete: typeof source !== 'string',
      broken: false,
    }
    images.set(this, state)
    state.pending = decodeSource(this, state, source)
  }
  async decode() {
    const state = images.get(this)
    await state?.pending
    if ((!state?.bitmap && !state?.svg) || state !== images.get(this))
      throw new DOMException(
        state?.svgError ? 'The source SVG cannot be decoded.' : 'The source image cannot be decoded.',
        'EncodingError',
      )
  }
}

export async function loadImage(source: ImageSource | Image, options: LoadImageOptions = {}): Promise<Image> {
  const input = source instanceof Image ? source.src : resolveSource(source, options)
  const bytes = input instanceof Promise ? await input : input
  if (bytes instanceof Uint8Array && !bytes.length) throw new Error('loadImage: empty image data')
  const image = new Image()
  if (typeof options.alt === 'string') image.alt = options.alt
  image.src = bytes
  await image.decode()
  return image
}
