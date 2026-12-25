import { readFile } from 'node:fs/promises'
import { domString, invalid } from '../canvas/webidl.js'
import { job, render } from '../native/binding.js'
import { getTextRenderer, type TextRenderer } from '../text/fonts.js'
import { svgMetadata } from './svg-document.js'
import { convertSVGTextToPath } from './svg-text.js'

export type ColorSpace = 'srgb' | 'display-p3'
export interface ImageDataSettings {
  colorSpace?: ColorSpace
}
export function readSpace(
  settings: ImageDataSettings | undefined,
  fallback: ColorSpace,
  method: string,
): ColorSpace {
  const value = settings?.colorSpace
  if (value === undefined) return fallback
  const prefix =
    (method === 'ImageData'
      ? "Failed to construct 'ImageData': "
      : `Failed to execute '${method}' on 'CanvasRenderingContext2D': `) +
    `Failed to read the 'colorSpace' property from 'ImageDataSettings': `
  const space = domString(value, prefix)
  if (space === 'srgb' || space === 'display-p3') return space
  return invalid(
    prefix,
    `The provided value '${space}' is not a valid enum value of type PredefinedColorSpace.`,
  )
}

export type Bitmap = { width: number; height: number; data: Buffer; colorSpace?: ColorSpace | 'icc-p3' }
// Each immutable buffer has at most one opposite gamut. Convert before
// building smaller levels so the original and converted caches stay separate.
const converted = new WeakMap<Buffer, Bitmap>()
export function inSpace(bitmap: Bitmap, target: ColorSpace): Bitmap {
  const { data, width, height, colorSpace = 'srgb' } = bitmap
  if ((colorSpace === 'srgb') === (target === 'srgb')) return bitmap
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

// Each immutable decoded buffer can retain one smaller raster, never a canvas
// or its commands. A new src gets a different buffer and its own cache key.
const levels = new WeakMap<Buffer, { key: string; bitmap: Bitmap }>()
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
  const cached = levels.get(source.data)
  if (cached?.key === key) return cached.bitmap
  const args = [0, source.width, source.height, x, y, w, h, depth]
  const data = render(job(width, height, [{ op: 'reduce', args, text: '' }], [source.data], 'reduce'))
  const bitmap = { width, height, data }
  if (data.length <= 4 * 1024 * 1024) levels.set(source.data, { key, bitmap })
  return bitmap
}

export type SvgSource = {
  renderer: TextRenderer
  data: Buffer
  width: number
  height: number
  viewport?: { w: number; h: number; width: number; height: number }
  tiles: Map<string, Bitmap>
  bytes: number
}
type ImageState = { svg?: SvgSource; bitmap?: Bitmap; complete: boolean; broken: boolean }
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
  const cached = source.tiles.get(key)
  if (cached) return cached
  const command = { op: 'svgTile', args: [vw, vh, +scale], text: '' }
  const data = render(job(width, height, [command], [source.data], 'svgTile'))
  const tile = { width, height, data }
  const limit = 4 * 1024 * 1024
  if (data.length <= limit) {
    if (source.bytes + data.length > limit || source.tiles.size >= 32) {
      source.tiles.clear()
      source.bytes = 0
    }
    source.tiles.set(key, tile)
    source.bytes += data.length
  }
  return tile
}

function svgBytes(bytes: Uint8Array) {
  let i = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0
  while (bytes[i] === 32 || bytes[i] === 9 || bytes[i] === 10 || bytes[i] === 13) i++
  return bytes[i] === 60
}

function decodeBitmap(bytes: Uint8Array): Bitmap {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const request = job(1, 1, [], [data], 'decode')
  const pixels = render(request)
  const size = request.resources[1]
  return {
    width: size.readUInt32BE(0),
    height: size.readUInt32BE(4),
    data: pixels,
    colorSpace: size[8] === 2 ? 'icc-p3' : size[8] === 1 ? 'display-p3' : 'srgb',
  }
}

async function imageBytes(source: string) {
  if (!source.startsWith('data:')) return readFile(source)
  const comma = source.indexOf(',')
  if (comma < 0) throw new Error('Invalid data URL')
  const body = source.slice(comma + 1)
  return /;base64$/i.test(source.slice(0, comma))
    ? Buffer.from(body, 'base64')
    : Buffer.from(decodeURIComponent(body), 'utf8')
}

export class Image {
  alt = ''
  onload?: () => void
  onerror?: (event: Event) => void
  #src: Uint8Array | string | null = null
  #pending?: Promise<void>
  constructor(
    public width = 0,
    public height = 0,
  ) {
    images.set(this, { complete: true, broken: false })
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
    return this.complete && (state?.bitmap || state?.svg)
      ? typeof this.#src === 'string'
        ? this.#src
        : '[Buffer]'
      : null
  }
  get src(): Uint8Array | string | null {
    return this.#src
  }
  set src(source: Uint8Array | string) {
    this.#src = source
    const state: ImageState = { complete: typeof source !== 'string', broken: false }
    images.set(this, state)
    this.#pending = this.#load(source, state)
  }
  async #load(source: Uint8Array | string, state: ImageState) {
    try {
      const data = typeof source === 'string' ? await imageBytes(source) : source
      if (images.get(this) !== state) return
      if (svgBytes(data)) {
        const source = Buffer.from(data)
        const copy =
          source.includes('<text') || source.includes(':text') ? convertSVGTextToPath(source) : source
        const renderer = getTextRenderer()
        state.svg = { data: copy, renderer, ...svgSize(copy, 300, 150, renderer), tiles: new Map(), bytes: 0 }
      } else state.bitmap = decodeBitmap(data)
      this.width = this.naturalWidth
      this.height = this.naturalHeight
    } catch {
      // A failed Buffer is still pending until the error event.
    }
    await Promise.resolve()
    if (images.get(this) !== state) return
    state.complete = true
    state.broken = !state.bitmap && !state.svg
    if (!state.broken) this.onload?.()
    else this.onerror?.(new Event('error'))
  }
  async decode() {
    const state = images.get(this)
    await this.#pending
    if ((!state?.bitmap && !state?.svg) || state !== images.get(this))
      throw new DOMException('The source image cannot be decoded.', 'EncodingError')
  }
}

export async function loadImage(source: string | Uint8Array | ArrayBuffer): Promise<Image> {
  const image = new Image()
  image.src = source instanceof ArrayBuffer ? new Uint8Array(source) : source
  await image.decode()
  return image
}

export class ImageData {
  readonly width: number
  readonly height: number
  readonly #data: Uint8ClampedArray
  get data() {
    return this.#data
  }
  readonly #space: ColorSpace
  get colorSpace() {
    return this.#space
  }
  constructor(width: number, height: number, settings?: ImageDataSettings)
  constructor(data: Uint8ClampedArray, width: number, height?: number, settings?: ImageDataSettings)
  constructor(
    first: number | Uint8ClampedArray,
    second: number,
    third?: number | ImageDataSettings,
    settings: ImageDataSettings | undefined = undefined,
  ) {
    this.#space = readSpace(
      typeof first === 'number' ? (third as ImageDataSettings) : settings,
      'srgb',
      'ImageData',
    )
    this.width = typeof first === 'number' ? first : second
    this.height =
      typeof first === 'number' ? second : ((third as number | undefined) ?? first.length / (4 * second))
    const n = this.width * this.height
    if (
      !Number.isInteger(this.width) ||
      !Number.isInteger(this.height) ||
      this.width < 0 ||
      this.height < 0 ||
      n > 32000000 ||
      (typeof first !== 'number' && first.length !== n * 4)
    )
      throw new RangeError('Invalid ImageData dimensions')
    this.#data = typeof first === 'number' ? new Uint8ClampedArray(n * 4) : first
    Object.defineProperty(this, 'data', { value: this.#data, enumerable: true, configurable: true })
  }
}
