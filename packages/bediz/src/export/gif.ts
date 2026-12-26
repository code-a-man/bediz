import { isTypedArray, isUint8Array } from 'node:util/types'
import { pathEnum } from '../canvas/path.js'
import { job, render } from '../native/binding.js'
import { numberExpected } from './encode.js'

export interface GifConfig {
  /** Quantization quality from 1 to 30. Lower values favor accuracy. */
  quality?: number
}

export interface GifEncoderConfig extends GifConfig {
  /** Zero repeats indefinitely. */
  repeat?: number
}

export const GifDisposal = { Keep: 0, Background: 1, Previous: 2 } as const
export type GifDisposal = (typeof GifDisposal)[keyof typeof GifDisposal]

export interface GifFrameConfig {
  /** Milliseconds. Defaults to 100 and is stored in 10 ms units. */
  delay?: number
  disposal?: GifDisposal
  transparent?: number
  left?: number
  top?: number
}

function invalid(message: string): never {
  throw Object.assign(new Error(message), { code: 'InvalidArg' })
}

function integer(value: number, field = '') {
  const signed = field === 'GifEncoderConfig.repeat'
  if (typeof value !== 'number') {
    const error = numberExpected(value, signed ? 'i32' : 'u32')
    if (field) error.message += ` on ${field}`
    throw error
  }
  return signed ? value | 0 : value >>> 0
}

function checkPixels(data: unknown) {
  if (isUint8Array(data)) return
  if (isTypedArray(data)) invalid(`Expected Uint8Array, got ${data.constructor.name}`)
  invalid(Object(data) === data ? 'Get TypedArray info failed' : 'Failed to create reference from TypedArray')
}

const trailer = Buffer.from([0x3b])

const dispose: typeof Symbol.dispose = Symbol.dispose ?? Symbol.for('nodejs.dispose')

/** Compress straight RGBA on addFrame so callers can reuse the input immediately. */
export class GifEncoder implements Disposable {
  readonly #width: number
  readonly #height: number
  readonly #repeat: number
  readonly #quality: number
  readonly #frames: Buffer[] = []

  constructor(width: number, height: number, config?: GifEncoderConfig) {
    this.#width = integer(width) & 0xffff
    this.#height = integer(height) & 0xffff
    const { repeat = 0, quality = 10 } = config ?? {}
    const loops = integer(repeat, 'GifEncoderConfig.repeat')
    // A positive count that wraps to zero omits the loop extension.
    this.#repeat = loops <= 0 ? 0 : loops & 0xffff || -1
    this.#quality = Math.max(1, Math.min(30, integer(quality, 'GifEncoderConfig.quality')))
  }

  get width() {
    return this.#width
  }
  get height() {
    return this.#height
  }
  get frameCount() {
    return this.#frames.length
  }

  addFrame(data: Uint8Array, width: number, height: number, config?: GifFrameConfig): void {
    checkPixels(data)
    const w = integer(width)
    const h = integer(height)
    const { delay = 100, disposal = GifDisposal.Keep, transparent, left = 0, top = 0 } = config ?? {}
    const args = [
      this.#quality,
      Math.max(1, Math.floor(integer(delay, 'GifFrameConfig.delay') / 10) & 0xffff),
      1 + pathEnum(disposal, 'GifDisposal', 2, ' on GifFrameConfig.disposal'),
      transparent === undefined ? -1 : integer(transparent, 'GifFrameConfig.transparent') & 255,
      integer(left, 'GifFrameConfig.left') & 0xffff,
      integer(top, 'GifFrameConfig.top') & 0xffff,
    ]
    if (w > 65535 || h > 65535) invalid('GIF frame dimensions must fit in 16 bits')
    const expected = w * h * 4
    if (data.byteLength !== expected)
      invalid(
        `Invalid data length: expected ${expected} bytes for ${w}x${h} RGBA image, got ${data.byteLength}`,
      )
    if (w * h > 32_000_000) invalid('GIF frame exceeds the 32 million pixel limit')
    if (this.frameCount === 0) args.push(this.#width, this.#height, this.#repeat)
    const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    this.#frames.push(render(job(w, h, [{ op: 'gifFrame', args, text: '' }], [pixels], 'gifFrame')))
  }

  finish(): Buffer {
    if (!this.frameCount) invalid('Cannot encode GIF with no frames')
    const data = Buffer.concat([...this.#frames, trailer])
    this.dispose()
    return data
  }

  dispose(): void {
    this.#frames.length = 0
  }

  [dispose](): void {
    this.dispose()
  }
}
