import { domString, invalid, numeric, requireArgs } from '../canvas/webidl.js'
import type { ColorSpace } from './assets.js'

// Matches image.MAX_RASTER_PIXELS in Blood for a 256 MiB RGBA8 surface.
export const maxRasterPixels = (256 * 1024 * 1024) / 4

export type ImageDataPixelFormat = 'rgba-unorm8' | 'rgba-float16' | 'rgba-float32'
export type Float16Pixels = typeof globalThis extends { Float16Array: { prototype: infer T } } ? T : never
export type ImageDataArray = Uint8ClampedArray | Float16Pixels | Float32Array
export interface ImageDataSettings {
  colorSpace?: ColorSpace
  pixelFormat?: ImageDataPixelFormat
}

export const createPrefix = "Failed to execute 'createImageData' on 'CanvasRenderingContext2D': "
export const getPrefix = "Failed to execute 'getImageData' on 'CanvasRenderingContext2D': "
export const putPrefix = "Failed to execute 'putImageData' on 'CanvasRenderingContext2D': "
const construct = "Failed to construct 'ImageData': "

export function pixelSettings(settings: ImageDataSettings | undefined, fallback: ColorSpace, prefix: string) {
  if (settings != null && Object(settings) !== settings)
    invalid(prefix, "The provided value is not of type 'ImageDataSettings'.")
  const space = settings?.colorSpace
  const spacePrefix = `${prefix}Failed to read the 'colorSpace' property from 'ImageDataSettings': `
  const colorSpace = space === undefined ? fallback : domString(space, spacePrefix)
  if (colorSpace !== 'srgb' && colorSpace !== 'display-p3')
    return invalid(
      spacePrefix,
      `The provided value '${colorSpace}' is not a valid enum value of type PredefinedColorSpace.`,
    )
  const format = settings?.pixelFormat
  const formatPrefix = `${prefix}Failed to read the 'pixelFormat' property from 'ImageDataSettings': `
  const pixelFormat = format === undefined ? 'rgba-unorm8' : domString(format, formatPrefix)
  if (pixelFormat !== 'rgba-unorm8' && pixelFormat !== 'rgba-float16' && pixelFormat !== 'rgba-float32')
    return invalid(
      formatPrefix,
      `The provided value '${pixelFormat}' is not a valid enum value of type ImageDataPixelFormat.`,
    )
  return { colorSpace, pixelFormat } as const
}

export function pixelLong(value: unknown, prefix: string) {
  const n = Math.trunc(numeric(value, prefix))
  if (!Number.isFinite(n)) {
    if (prefix === createPrefix && typeof value === 'number') return 0
    invalid(
      prefix,
      Number.isNaN(n) ? "Value is not of type 'long'." : "Value is infinite and not of type 'long'.",
    )
  }
  if (n < -2147483648 || n > 2147483647) invalid(prefix, "Value is outside the 'long' value range.")
  return n
}

type PixelInfo = Required<ImageDataSettings> & { width: number; height: number; data: ImageDataArray }
const pixelInfo = Symbol('pixelInfo')

function infoFor(image: ImageData<ImageDataArray> & { [pixelInfo]?: PixelInfo }) {
  const info = image?.[pixelInfo]
  if (!info || !Object.hasOwn(image, pixelInfo)) throw new TypeError('Illegal invocation')
  return info
}

function checkSize(w: number, h: number, prefix: string) {
  if (w * h > maxRasterPixels || w > 2147483647 || h > 2147483647)
    throw new DOMException(`${prefix}The requested image size exceeds the supported range.`, 'IndexSizeError')
}

export function checkPixelFormat(pixelFormat: ImageDataPixelFormat, prefix: string) {
  if (pixelFormat === 'rgba-float16' && typeof Float16Array === 'undefined')
    throw new DOMException(
      `${prefix}Float16Array is not supported by this JavaScript runtime.`,
      'NotSupportedError',
    )
}

function allocate(length: number, pixelFormat: ImageDataPixelFormat, prefix = createPrefix) {
  checkPixelFormat(pixelFormat, prefix)
  if (pixelFormat === 'rgba-float16') return new Float16Array(length)
  if (pixelFormat === 'rgba-float32') return new Float32Array(length)
  return new Uint8ClampedArray(length)
}

function init(target: ImageData<ImageDataArray>, info: PixelInfo) {
  Object.defineProperty(target, pixelInfo, { value: Object.freeze(info) })
  if (info.data instanceof Uint8ClampedArray)
    Object.defineProperty(target, 'data', { value: info.data, enumerable: true, configurable: true })
  return target
}

export class ImageData<T extends ImageDataArray = Uint8ClampedArray> {
  get width() {
    return infoFor(this).width
  }
  get height() {
    return infoFor(this).height
  }
  get colorSpace() {
    return infoFor(this).colorSpace
  }
  get pixelFormat() {
    return infoFor(this).pixelFormat
  }
  get data(): T {
    return infoFor(this).data as T
  }

  constructor(width: number, height: number, settings?: ImageDataSettings)
  constructor(data: T, width: number, height?: number, settings?: ImageDataSettings)
  constructor(
    first: number | T,
    second: number,
    third: number | ImageDataSettings | undefined = undefined,
    settings?: ImageDataSettings,
  ) {
    // biome-ignore lint/complexity/noArguments: Web IDL checks the original number of arguments
    requireArgs(construct, arguments.length, 2)
    const array =
      first instanceof Uint8ClampedArray ||
      first instanceof Float32Array ||
      (typeof Float16Array !== 'undefined' && first instanceof Float16Array)
        ? first
        : undefined
    if (array?.buffer instanceof SharedArrayBuffer)
      invalid(construct, `The provided ${array.constructor.name} value must not be shared.`)
    const width = numeric(array ? second : first, construct) >>> 0
    const height =
      array && third === undefined && settings === undefined
        ? undefined
        : numeric(array ? third : second, construct) >>> 0
    const options = pixelSettings(array ? settings : (third as ImageDataSettings), 'srgb', construct)
    if (!width || height === 0)
      throw new DOMException(
        `${construct}The source ${!width ? 'width' : 'height'} is zero or not a number.`,
        'IndexSizeError',
      )
    if (array) {
      const format =
        array instanceof Uint8ClampedArray
          ? 'rgba-unorm8'
          : array instanceof Float32Array
            ? 'rgba-float32'
            : 'rgba-float16'
      if (options.pixelFormat !== format)
        throw new DOMException(
          `${construct}${array.constructor.name} must use ${format} pixelFormat.`,
          'InvalidStateError',
        )
      if (!array.length)
        throw new DOMException(`${construct}The input data has zero elements.`, 'InvalidStateError')
      if (array.length % 4)
        throw new DOMException(
          `${construct}The input data length is not a multiple of 4.`,
          'InvalidStateError',
        )
      if (array.length % (4 * width))
        throw new DOMException(
          `${construct}The input data length is not a multiple of (4 * width).`,
          'IndexSizeError',
        )
      if (height !== undefined && array.length !== width * height * 4)
        throw new DOMException(
          `${construct}The input data length is not equal to (4 * width * height).`,
          'IndexSizeError',
        )
    }
    const rows = height ?? (array?.length ?? 0) / (width * 4)
    checkSize(width, rows, construct)
    const data = array ?? allocate(width * rows * 4, options.pixelFormat, construct)
    init(this, { width, height: rows, data, ...options })
  }
}

// Canvas permits empty allocations, while the public constructor rejects them.
export function makePixels(
  width: number,
  height: number,
  options: Required<ImageDataSettings>,
  bytes?: Buffer,
) {
  checkSize(width, height, createPrefix)
  if (bytes && options.pixelFormat === 'rgba-unorm8' && bytes.length === width * height * 4) {
    const data = new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.length)
    return init(Object.create(ImageData.prototype), { width, height, data, ...options })
  }
  return allocatePixels(width, height, options, bytes)
}

function allocatePixels(width: number, height: number, options: Required<ImageDataSettings>, bytes?: Buffer) {
  // Float16 canvases return the requested representation directly.
  if (bytes && bytes.length > width * height * 4) {
    const data =
      options.pixelFormat === 'rgba-float16'
        ? new Float16Array(bytes.buffer, bytes.byteOffset, width * height * 4)
        : new Float32Array(bytes.buffer, bytes.byteOffset, width * height * 4)
    return init(Object.create(ImageData.prototype), { width, height, data, ...options })
  }
  const data = allocate(width * height * 4, options.pixelFormat)
  if (bytes && !(data instanceof Uint8ClampedArray)) {
    // Recover each stored premultiplied channel before normalizing. At partial
    // alpha, the unpremultiplied byte has already been rounded once.
    const scale = Math.fround(1 / 255)
    for (let i = 0; i < data.length; i += 4) {
      const a = bytes[i + 3]
      if (!a) continue
      const alpha = Math.fround(a * scale)
      const factor = Math.fround(1 / alpha)
      for (let j = i; j < i + 3; j++) {
        const channel = Math.round((bytes[j] * a) / 255)
        data[j] = Math.fround(channel * scale) * factor
      }
      data[i + 3] = alpha
    }
  }
  return init(Object.create(ImageData.prototype), { width, height, data, ...options })
}

// Keep snapshots within the same 256 MiB resource budget on Node versions
// without Float16Array. Round binary32 to binary16, ties to even.
function halfBytes(data: Float32Array) {
  if (typeof Float16Array !== 'undefined') return Buffer.from(new Float16Array(data).buffer)
  const bits = new Uint32Array(data.buffer, data.byteOffset, data.length)
  const half = new Uint16Array(data.length)
  for (let i = 0; i < bits.length; i++) {
    const sign = (bits[i] >>> 16) & 0x8000
    const exponent = ((bits[i] >>> 23) & 255) - 127
    const fraction = bits[i] & 0x7fffff
    if (exponent > 15) half[i] = sign | (exponent === 128 && fraction ? 0x7e00 : 0x7c00)
    else if (exponent < -25) half[i] = sign
    else {
      const shift = 13 + Math.max(0, -14 - exponent)
      const mantissa = fraction | 0x800000
      const rounded = (mantissa + (1 << (shift - 1)) - 1 + ((mantissa >>> shift) & 1)) >>> shift
      half[i] = sign | ((Math.max(0, exponent + 14) << 10) + rounded)
    }
  }
  return Buffer.from(half.buffer)
}

// Snapshot the original channels before the caller can modify ImageData.
export function pixelBytes(data: ImageDataArray, floating = false): Buffer {
  if (data instanceof Uint8ClampedArray) return Buffer.from(data)
  if (floating) {
    if (data instanceof Float32Array) return halfBytes(data)
    return Buffer.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
  }
  const bytes = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i++) bytes[i] = Math.fround(data[i] * 255)
  return Buffer.from(bytes.buffer)
}
