import { readFile } from 'node:fs/promises'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'

export interface LoadImageOptions {
  alt?: string
  maxRedirects?: number
  requestOptions?: RequestOptions
}

async function download(url: URL, options: LoadImageOptions) {
  let request = options.requestOptions ?? {}
  let remaining = options.maxRedirects
  if (remaining === undefined || remaining < 0 || !Number.isFinite(remaining)) remaining = 20
  for (;;) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new TypeError('unsupported image protocol')
    const http = url.protocol === 'https:' ? await import('node:https') : await import('node:http')
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      http.get(url, request, resolve).on('error', reject)
    })
    const status = response.statusCode ?? 0
    if (status >= 200 && status < 300) return buffer(response)
    response.resume()
    const location = response.headers.location
    if ((status !== 301 && status !== 302) || !location || remaining-- <= 0)
      throw new Error(`remote source rejected with status code ${status}`)
    const next = new URL(location, url)
    // Never forward the caller's credentials or custom headers to a different origin.
    if (next.origin !== url.origin) request = { signal: request.signal, timeout: request.timeout }
    url = next
  }
}

export type ImageSource = string | URL | Uint8Array | ArrayBufferLike | Readable

export function resolveSource(source: ImageSource, options: LoadImageOptions) {
  if (source instanceof Uint8Array) return source
  if (source instanceof ArrayBuffer || source instanceof SharedArrayBuffer) return new Uint8Array(source)
  if (source instanceof Readable) return buffer(source)
  if (typeof source === 'string') {
    if (!/^\s*(?:https?|file):/i.test(source)) return source
    source = new URL(source)
  }
  if (source instanceof URL) {
    if (source.protocol === 'data:') return source.href
    if (source.protocol === 'file:') return fileURLToPath(source)
    return download(source, options)
  }
  if (Array.isArray(source)) return Buffer.from(source)
  if (source && (source as { type?: string }).type === 'Buffer')
    return Buffer.from((source as { data: number[] }).data)
  throw new TypeError('unsupported image source')
}

function inlineSvg(source: string) {
  let text = source.trimStart()
  if (!text.startsWith('<')) return false
  if (text.startsWith('<?xml')) {
    const end = text.indexOf('?>')
    if (end < 0) return false
    text = text.slice(end + 2).trimStart()
  }
  while (text.startsWith('<!--')) {
    const end = text.indexOf('-->', 4)
    if (end < 0) return false
    text = text.slice(end + 3).trimStart()
  }
  return /^<svg\b/i.test(text)
}

export async function imageBytes(source: string) {
  if (inlineSvg(source)) return Buffer.from(source)
  if (/^\s*https?:/i.test(source)) return download(new URL(source), {})
  let start = 0
  while (source.charCodeAt(start) <= 0x20) start++
  if (source.slice(start, start + 5).toLowerCase() !== 'data:') return readFile(source)
  // Fetch's data URL parser handles percent-encoded binary bytes and base64.
  const response = await fetch(source)
  return Buffer.from(await response.arrayBuffer())
}
