import { ReadableStream } from 'node:stream/web'
import { domString, invalid, numeric } from '../canvas/webidl.js'
import {
  type AvifConfig,
  type ChromaSubsampling,
  type EncodeFormat,
  type EncodeOptions,
  encodeAsync,
  type Job,
  job,
} from '../native/binding.js'
import { type Metadata, prepareMetadata } from './metadata.js'

export type ImageMime = `image/${EncodeFormat}`
export interface ConvertToBlobOptions {
  type?: string
  quality?: number
}

export function checkFormat(value: string, mime = false): EncodeFormat {
  const format = mime ? value.replace(/^image\//, '') : value
  if (
    (!mime || value.startsWith('image/')) &&
    (format === 'gif' || format === 'png' || format === 'jpeg' || format === 'webp' || format === 'avif')
  )
    return format
  throw Object.assign(new Error(`${value} is not valid ${mime ? 'mime' : 'format'}`), { code: 'InvalidArg' })
}

export function dimensionLimit(format: EncodeFormat) {
  if (format === 'jpeg') return 65500
  if (format === 'webp') return 16383
  if (format === 'gif') return 65535
  return Infinity
}

export function numberExpected(raw: unknown, type: 'u32' | 'i32' | 'f64', detail = '') {
  const name = raw === null ? 'Null' : typeof raw
  const kind = name[0].toUpperCase() + name.slice(1)
  return Object.assign(
    new Error(`${detail}Failed to convert napi value ${kind} into rust type \`${type}\``),
    { code: 'NumberExpected' },
  )
}

function readAvifConfig(value: Record<string, unknown>, strict: boolean): AvifConfig | undefined {
  const config: AvifConfig = {}
  for (const field of ['quality', 'alphaQuality', 'speed', 'threads'] as const) {
    const raw = value[field]
    if (raw === undefined || raw === null) continue
    if (typeof raw === 'number') {
      config[field] = raw >>> 0
      continue
    }
    if (!strict) return undefined
    const error = numberExpected(raw, 'u32')
    error.message += ` on AvifConfig.${field}`
    throw error
  }
  const rawChroma = value.chromaSubsampling
  if (rawChroma !== undefined && rawChroma !== null) {
    if (typeof rawChroma === 'number') {
      const n = rawChroma | 0
      if (n >= 0 && n <= 3) config.chromaSubsampling = n as ChromaSubsampling
      else if (strict)
        throw Object.assign(
          new Error(
            `value \`${n}\` does not match any variant of enum \`ChromaSubsampling\` on AvifConfig.chromaSubsampling`,
          ),
          { code: 'InvalidArg' },
        )
      else return undefined
    } else if (strict) {
      const error = numberExpected(
        rawChroma,
        'i32',
        'Failed to convert napi value into enum `ChromaSubsampling`. NumberExpected, ',
      )
      error.message += ' on AvifConfig.chromaSubsampling'
      throw error
    } else return undefined
  }
  return config
}

export interface NodeOptions {
  format: EncodeFormat
  settings?: EncodeOptions
  metadata?: Metadata
}

export function nodeOptions(value: string, raw: unknown, toBuffer = false): NodeOptions {
  const format = checkFormat(value, toBuffer)
  if (typeof raw === 'number') {
    const q = Math.min(100, raw >>> 0)
    if (format === 'png') return { format }
    return { format, settings: format === 'avif' ? { quality: q } : q }
  }
  if (format === 'gif' && toBuffer && raw == null) return { format, settings: 30 }
  if (typeof raw !== 'object' || raw === null) return { format }
  const obj = raw as Record<string, unknown>
  const config = readAvifConfig(obj, false)
  const metadata = prepareMetadata(format, obj)
  const compressionLevel = obj.compressionLevel
  const filters = obj.filters
  if (format === 'png') {
    return {
      format,
      metadata,
      settings: {
        compressionLevel: typeof compressionLevel === 'number' ? compressionLevel : undefined,
        filters: typeof filters === 'number' ? filters : undefined,
      },
    }
  }
  if (format === 'avif') return { format, settings: config }
  const quality = config?.quality === undefined ? undefined : Math.min(100, config.quality)
  if (format === 'jpeg') return { format, metadata, settings: toBuffer ? undefined : quality }
  if (format === 'webp' && config) return { format, settings: toBuffer ? 80 : quality }
  return { format }
}

export function streamQuality(format: string, quality: unknown): number | undefined {
  if (quality !== undefined && quality !== null && typeof quality !== 'number') {
    throw numberExpected(quality, 'u32')
  }
  return format !== 'png' && typeof quality === 'number' ? Math.min(100, quality >>> 0) : undefined
}

// Web APIs accept normalized quality in [0, 1]. Only toDataURL/toDataURLAsync
// read an AvifConfig object for image/avif; toBlob never reads object quality.
export function webOutput(
  type: unknown,
  quality: unknown,
  prefix: string,
  allowAvifConfig = false,
): { format: EncodeFormat; options?: EncodeOptions } {
  const mime = domString(type, prefix).toLowerCase()
  const format =
    mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/gif' || mime === 'image/avif'
      ? checkFormat(mime, true)
      : 'png'
  if (format === 'png') return { format }
  const inRange = typeof quality === 'number' && quality >= 0 && quality <= 1
  if (format === 'gif') return { format, options: inRange ? Math.round(quality * 100) : 30 }
  if (format === 'webp') {
    return { format, options: inRange ? (quality === 1 ? 100 : quality * 100 + 0) : 80 }
  }
  if (format === 'avif') {
    if (allowAvifConfig && typeof quality === 'object' && quality !== null) {
      return { format, options: readAvifConfig(quality as Record<string, unknown>, true) }
    }
    return { format, options: inRange ? { quality: Math.floor(quality * 100 + 0.5) } : {} }
  }
  return { format, options: inRange ? Math.floor(quality * 100 + 0.5) : undefined }
}

export const convertPrefix = "Failed to execute 'convertToBlob' on 'OffscreenCanvas': "
export function blobOptions(options: ConvertToBlobOptions | null) {
  if (options != null && Object(options) !== options)
    invalid(convertPrefix, "The provided value is not of type 'ImageEncodeOptions'.")
  const prefix = (key: string) =>
    `${convertPrefix}Failed to read the '${key}' property from 'ImageEncodeOptions': `
  const q = options?.quality
  const quality = q === undefined ? 1 : numeric(q, prefix('quality'))
  return webOutput(options?.type, quality, prefix('type'), false)
}

let nextStream = 1
function request(id: number, format: 'streamNext' | 'streamCancel') {
  return encodeAsync(job(1, 1, [{ op: format, args: [id], text: '' }], [], format))
}

// An abandoned reader must release its native surface just like cancel().
const abandoned = new FinalizationRegistry<number>((id) => {
  request(id, 'streamCancel').catch(() => {})
})

export function outputStream(snapshot: (id: number) => Job) {
  const id = nextStream++
  let first: Job | undefined = snapshot(id)
  first.resources = first.resources.slice()
  let chunk: Buffer | undefined
  let closed = false
  const token = {}
  const stream = new ReadableStream<Buffer>(
    {
      async pull(controller) {
        try {
          if (!chunk?.length) {
            const input = first
            first = undefined
            if (input) abandoned.register(token, id, token)
            const bytes = await (input ? encodeAsync(input) : request(id, 'streamNext'))
            if (closed) return
            if (!bytes.length) {
              abandoned.unregister(token)
              controller.close()
              return
            }
            chunk = bytes
          }
          controller.enqueue(chunk.subarray(0, 65536))
          chunk = chunk.subarray(65536)
        } catch (error) {
          abandoned.unregister(token)
          if (!closed) controller.error(error)
        }
      },
      async cancel() {
        closed = true
        chunk = undefined
        first = undefined
        if (abandoned.unregister(token)) await request(id, 'streamCancel')
      },
    },
    { highWaterMark: 0 },
  )
  return stream
}
