import { writeFileSync } from 'node:fs'
import type { ReadableStream } from 'node:stream/web'
import {
  blobOptions,
  type ConvertToBlobOptions,
  checkFormat,
  convertPrefix,
  dimensionLimit,
  type ImageMime,
  type NodeOptions,
  nodeOptions,
  outputStream,
  streamQuality,
  webOutput,
} from '../export/encode.js'
import {
  type AvifConfig,
  type EncodeFormat,
  type EncodeOptions,
  encodeAsync,
  type ImageMetadata,
  type JpegEncodeOptions,
  job,
  type PngEncodeOptions,
  render,
} from '../native/binding.js'
import { CanvasRenderingContext2D } from './context.js'
import {
  type ContextAttributes,
  contextOptions,
  dimension,
  Frame,
  frame,
  frames,
  type SvgExportFlag,
} from './frame.js'
import { pathEnum, pathOps } from './path.js'
import { domString, invalid } from './webidl.js'

export class Canvas {
  #ctx = new CanvasRenderingContext2D(this)
  constructor(width = 300, height = 150, flag?: SvgExportFlag) {
    // biome-ignore lint/correctness/noConstructorReturn: Canvas selects the SVG backend for the three-argument overload
    if (flag !== undefined && new.target === Canvas) return new SVGCanvas(width, height, flag)
    frames.set(
      this,
      new Frame(
        dimension(width, 'width', flag !== undefined, true),
        dimension(height, 'height', flag !== undefined, true),
        undefined,
        flag,
      ),
    )
  }
  get ctx() {
    return this.#ctx
  }
  get width() {
    return frame(this).w
  }
  get height() {
    return frame(this).h
  }
  set width(w: number) {
    const width = dimension(w, 'width', frame(this).svg !== undefined)
    frames.set(this, frame(this).resize(width, this.height))
  }
  set height(h: number) {
    const height = dimension(h, 'height', frame(this).svg !== undefined)
    frames.set(this, frame(this).resize(this.width, height))
  }
  getContext<T extends string>(
    kind: T extends '2d' ? never : T,
    settings?: ContextAttributes,
  ): CanvasRenderingContext2D | null
  getContext(kind: '2d', settings?: ContextAttributes): CanvasRenderingContext2D
  getContext(kind: string, settings: ContextAttributes | undefined = undefined) {
    let f = frame(this)
    if (kind !== '2d') {
      const type = f.svg ? 'SVGCanvas' : 'HTMLCanvasElement'
      const prefix = `Failed to execute 'getContext' on '${type}': `
      // biome-ignore lint/complexity/noArguments: distinguish omitted and undefined
      if (!arguments.length) invalid(prefix, '1 argument required, but only 0 present.')
      if (domString(kind, prefix) !== '2d') return null
    }
    const options =
      settings && (typeof settings === 'object' || typeof settings === 'function')
        ? contextOptions(settings, f.svg !== undefined)
        : undefined
    if (options) f = frame(this)
    if (!f.colorSpace) {
      if (options?.colorType === 'float16') f.enableFloat16()
      f.colorSpace = options?.colorSpace ?? 'srgb'
      f.desynchronized = options?.desynchronized ?? false
      f.willReadFrequently = options?.willReadFrequently ?? false
      if (f.colorSpace === 'display-p3') f.add('displayP3')
      if (options && !options.alpha) f.makeOpaque()
    }
    return this.#ctx
  }
  data(): Buffer {
    const f = frame(this)
    if (f.empty) return Buffer.alloc(0)
    return render(job(f.w, f.h, f.commands, f.resources, 'data'))
  }
  #encode(format: EncodeFormat, options?: EncodeOptions, limit = Infinity) {
    const f = frame(this)
    if (f.empty) throw new DOMException('The canvas has no pixels.', 'IndexSizeError')
    return job(
      Math.min(f.w, limit),
      Math.min(f.h, limit),
      f.commands,
      f.resources,
      checkFormat(format),
      options,
    )
  }
  #nodeEncode({ format, settings, metadata }: NodeOptions, mime = false) {
    const f = frame(this)
    if (f.empty) throw new DOMException('The canvas has no pixels.', 'IndexSizeError')
    if (Math.max(f.w, f.h) > dimensionLimit(format)) {
      if (mime) throw Object.assign(new Error(`encode image/${format} output failed`), { code: 'InvalidArg' })
      throw Object.assign(new Error(`Get ${format} data from surface failed`), { code: 'GenericFailure' })
    }
    const input = job(f.w, f.h, f.commands, f.resources, format, settings)
    if (metadata) input.metadata = metadata
    return input
  }
  /** GIF exports a single frame. */
  encodeSync(format: 'webp' | 'jpeg', quality?: number): Buffer
  encodeSync(format: 'jpeg', options: JpegEncodeOptions): Buffer
  encodeSync(format: 'png', options?: PngEncodeOptions): Buffer
  encodeSync(format: 'avif', cfg?: AvifConfig | number): Buffer
  encodeSync(format: 'gif', quality?: number): Buffer
  encodeSync(format: EncodeFormat, options?: EncodeOptions): Buffer
  encodeSync(format: EncodeFormat, options?: EncodeOptions) {
    return render(this.#nodeEncode(nodeOptions(format, options)))
  }
  encode(format: 'webp' | 'jpeg', quality?: number): Promise<Buffer>
  encode(format: 'jpeg', options: JpegEncodeOptions): Promise<Buffer>
  encode(format: 'png', options?: PngEncodeOptions): Promise<Buffer>
  encode(format: 'avif', cfg?: AvifConfig | number): Promise<Buffer>
  encode(format: 'gif', quality?: number): Promise<Buffer>
  encode(format: EncodeFormat, options?: EncodeOptions): Promise<Buffer>
  encode(format: EncodeFormat, options?: EncodeOptions) {
    // Argument conversion throws synchronously. Surface errors reject the promise.
    const request = nodeOptions(format, options)
    try {
      return encodeAsync(this.#nodeEncode(request))
    } catch (error) {
      return Promise.reject(error)
    }
  }
  encodeStream(format: 'webp' | 'jpeg', quality?: number): ReadableStream<Buffer>
  encodeStream(format?: 'png'): ReadableStream<Buffer>
  encodeStream(format: 'png' | 'jpeg' | 'webp' = 'png', quality?: number) {
    const options = streamQuality(format, quality)
    const f = frame(this)
    if (f.empty) throw new DOMException('The canvas has no pixels.', 'IndexSizeError')
    if (format !== 'png' && format !== 'jpeg' && format !== 'webp')
      throw Object.assign(new Error('Invalid mime'), { code: 'InvalidArg' })
    if (Math.max(f.w, f.h) > dimensionLimit(format))
      throw Object.assign(new Error('Encode image stream failed'), { code: 'GenericFailure' })
    return outputStream((id) => job(f.w, f.h, f.commands, f.resources, format, options, undefined, id))
  }
  savePng(path: string) {
    writeFileSync(path, this.encodeSync('png'))
  }
  toBuffer(mime?: 'image/png', options?: PngEncodeOptions): Buffer
  toBuffer(mime: 'image/jpeg' | 'image/webp', quality?: number): Buffer
  toBuffer(mime: 'image/jpeg', options: ImageMetadata): Buffer
  toBuffer(mime: 'image/avif', cfg?: AvifConfig | number): Buffer
  toBuffer(mime: 'image/gif', quality?: number): Buffer
  toBuffer(mime?: ImageMime, options?: PngEncodeOptions | AvifConfig | number): Buffer
  toBuffer(mime: ImageMime = 'image/png', options?: PngEncodeOptions | AvifConfig | number) {
    return render(this.#nodeEncode(nodeOptions(mime, options, true), true))
  }
  #urlJob(type: string, quality: unknown, method: string) {
    const { format, options } = webOutput(
      type,
      quality,
      `Failed to execute '${method}' on 'HTMLCanvasElement': `,
      true,
    )
    const f = frame(this)
    if (f.empty || Math.max(f.w, f.h) > dimensionLimit(format)) return
    return { format, input: this.#encode(format, options) }
  }
  toDataURL(mime?: 'image/png'): string
  toDataURL(mime: 'image/jpeg' | 'image/webp', quality?: number): string
  toDataURL(mime: 'image/gif', quality?: number): string
  toDataURL(mime?: 'image/jpeg' | 'image/webp' | 'image/png' | 'image/gif', quality?: number): string
  toDataURL(mime?: 'image/avif', cfg?: AvifConfig | number): string
  toDataURL(type?: string, quality?: unknown): string
  toDataURL(type = 'image/png', quality?: unknown) {
    const data = this.#urlJob(type, quality, 'toDataURL')
    return data ? `data:image/${data.format};base64,${render(data.input).toString('base64')}` : 'data:,'
  }
  toDataURLAsync(mime?: 'image/png'): Promise<string>
  toDataURLAsync(mime: 'image/jpeg' | 'image/webp', quality?: number): Promise<string>
  toDataURLAsync(mime: 'image/gif', quality?: number): Promise<string>
  toDataURLAsync(
    mime?: 'image/jpeg' | 'image/webp' | 'image/png' | 'image/gif',
    quality?: number,
  ): Promise<string>
  toDataURLAsync(mime?: 'image/avif', cfg?: AvifConfig | number): Promise<string>
  toDataURLAsync(type?: string, quality?: unknown): Promise<string>
  async toDataURLAsync(type = 'image/png', quality?: unknown) {
    const data = this.#urlJob(type, quality, 'toDataURLAsync')
    return data
      ? `data:image/${data.format};base64,${(await encodeAsync(data.input)).toString('base64')}`
      : 'data:,'
  }
  async #blob({ format, options }: ReturnType<typeof webOutput>) {
    const bytes = await encodeAsync(this.#encode(format, options, dimensionLimit(format)))
    return new Blob([bytes as Buffer<ArrayBuffer>], { type: `image/${format}` })
  }
  toBlob(callback: (blob: Blob | null) => void, type = 'image/png', quality?: unknown) {
    const prefix = "Failed to execute 'toBlob' on 'HTMLCanvasElement': "
    // biome-ignore lint/complexity/noArguments: WebIDL distinguishes omitted and undefined
    if (!arguments.length) invalid(prefix, '1 argument required, but only 0 present.')
    if (typeof callback !== 'function') invalid(prefix, "parameter 1 is not of type 'Function'.")
    const result = this.#blob(webOutput(type, quality, prefix, false))
    const deliver = (blob: Blob | null) => queueMicrotask(() => callback(blob))
    result.then(deliver, () => deliver(null))
  }
  async convertToBlob(options: ConvertToBlobOptions | null = {}) {
    const settings = blobOptions(options)
    if (frame(this).empty)
      throw new DOMException(`${convertPrefix}The size of the OffscreenCanvas is zero.`, 'IndexSizeError')
    return this.#blob(settings)
  }
}
export { Canvas as CanvasElement }
export class SVGCanvas extends Canvas {
  constructor(width: number, height: number, flag: SvgExportFlag) {
    const mode = pathEnum(flag, 'SvgExportFlag', 4)
    if (mode === 0 || mode === 3)
      throw Object.assign(
        new Error(`value \`${mode}\` does not match any variant of enum \`SvgExportFlag\``),
        { code: 'InvalidArg' },
      )
    super(width, height, mode as SvgExportFlag)
  }
  getContent(): Buffer {
    const f = frame(this)
    const data = render(job(f.w, f.h, f.commands, f.resources, 'svg', f.svg))
    // Export consumes the document. Preserve the context and current path,
    // releasing image and font resources owned by completed drawing commands.
    const next = f.resize(f.w, f.h)
    next.state = f.state
    next.stack = f.stack
    next.pathStarted = f.pathStarted
    let nested = 0
    for (const cmd of f.commands) {
      if (cmd.op === 'pushPath') nested++
      if (
        !nested &&
        (pathOps.has(cmd.op) ||
          ['alpha', 'smooth', 'antialias', 'shadow', 'filter', 'blend'].includes(cmd.op))
      )
        next.commands.push(cmd)
      if (cmd.op === 'popPath' || cmd.op === 'appendPath' || cmd.op === 'combinePaths') nested--
    }
    frames.set(this, next)
    return data
  }
}

export type SvgCanvas = SVGCanvas
export function createCanvas(width?: number, height?: number): Canvas
export function createCanvas(width: number, height: number, flag: SvgExportFlag): SVGCanvas
export function createCanvas(width = 300, height = 150, flag?: SvgExportFlag) {
  return flag === undefined ? new Canvas(width, height) : new SVGCanvas(width, height, flag)
}
