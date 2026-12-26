import zlib from 'node:zlib'
import type { EncodeFormat, ImageMetadata } from '../native/binding.js'

const fields = ['title', 'author', 'description', 'copyright', 'software', 'comment'] as const

// Descriptors are captured at encode time. Workers receive Uint8Arrays after cloning.
export interface Metadata {
  chunks: Uint8Array[]
  dpi?: number
}

export function prepareMetadata(format: EncodeFormat, raw: Record<string, unknown>): Metadata | undefined {
  const resolution = raw.resolution
  const dpi =
    typeof resolution === 'number' && Number.isFinite(resolution) && resolution >= 1
      ? Math.trunc(resolution)
      : undefined
  let text: ImageMetadata | undefined
  for (const key of fields) {
    const value = raw[key]
    if (typeof value !== 'string' || !value) continue
    const clean = value.replaceAll('\0', '')
    if (!clean) continue
    text ??= {}
    text[key] = clean
  }
  if (!text && !dpi) return
  if (format === 'png') return { chunks: pngChunks(text, dpi) }
  if (format === 'jpeg') return { chunks: text ? jpegSegments(text) : [], dpi }
}

// Early Node releases lack zlib.crc32. Only metadata chunks need this fallback.
function crc32(bytes: Uint8Array) {
  if (zlib.crc32) return zlib.crc32(bytes)
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc >>> 0
}

function pngChunk(type: string, payload: Buffer) {
  const out = Buffer.allocUnsafe(payload.length + 12)
  out.writeUInt32BE(payload.length)
  out.write(type, 4, 'ascii')
  payload.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
  return out
}

function pngChunks(text?: ImageMetadata, dpi?: number) {
  const chunks: Buffer[] = []
  if (dpi) {
    const ppm = Math.min(0x7fffffff, Math.round(dpi * 39.3701))
    const density = Buffer.allocUnsafe(9)
    density.writeUInt32BE(ppm)
    density.writeUInt32BE(ppm, 4)
    density[8] = 1
    chunks.push(pngChunk('pHYs', density))
  }
  if (!text) return chunks
  for (const key of fields) {
    const value = text[key]
    if (!value) continue
    const keyword = key[0].toUpperCase() + key.slice(1)
    // Latin-1 printable characters and LF fit tEXt. iTXt uses uncompressed
    // UTF-8 with empty language and translated keyword fields.
    if (/^[\n -~\u00a0-\u00ff]+$/.test(value)) {
      chunks.push(pngChunk('tEXt', Buffer.from(`${keyword}\0${value}`, 'latin1')))
    } else {
      chunks.push(pngChunk('iTXt', Buffer.from(`${keyword}\0\0\0\0\0${value}`)))
    }
  }
  return chunks
}

function xmlText(raw: string) {
  return raw
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\r', '&#xD;')
}

function jpegSegment(type: number, value: string, label: string, prefix = '') {
  const size = Buffer.byteLength(value)
  const limit = 65533 - prefix.length
  if (size > limit) {
    const name = type === 0xffe1 ? 'APP1' : 'COM'
    throw new RangeError(`The JPEG ${label} is ${size} bytes; one ${name} segment holds at most ${limit}.`)
  }
  const out = Buffer.allocUnsafe(4 + prefix.length + size)
  out.writeUInt16BE(type)
  out.writeUInt16BE(out.length - 2, 2)
  out.write(prefix + value, 4)
  return out
}

function jpegSegments(text: ImageMetadata) {
  const chunks: Buffer[] = []
  const tags: string[] = []
  for (const key of fields) {
    if (key === 'comment' || !text[key]) continue
    const value = xmlText(text[key])
    if (!value) continue
    if (key === 'author') {
      tags.push(`<dc:creator><rdf:Seq><rdf:li>${value}</rdf:li></rdf:Seq></dc:creator>`)
    } else if (key === 'software') {
      tags.push(`<xmp:CreatorTool>${value}</xmp:CreatorTool>`)
    } else {
      const name = key === 'copyright' ? 'rights' : key
      tags.push(`<dc:${name}><rdf:Alt><rdf:li xml:lang="x-default">${value}</rdf:li></rdf:Alt></dc:${name}>`)
    }
  }
  if (tags.length) {
    const xml = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
${tags.join('\n')}
</rdf:Description>
</rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
    chunks.push(jpegSegment(0xffe1, xml, 'XMP metadata', 'http://ns.adobe.com/xap/1.0/\0'))
  }
  if (text.comment) chunks.push(jpegSegment(0xfffe, text.comment, 'comment'))
  return chunks
}

// The native encoders always emit IHDR (optionally followed by iCCP) or a
// JFIF APP0 marker first. Keep the compressed pixels and color profile intact.
export function insertMetadata(bytes: Buffer, { chunks, dpi }: Metadata) {
  let at = 20
  if (bytes[0] === 0x89) {
    at = 33
    if (bytes.toString('ascii', at + 4, at + 8) === 'iCCP') at += bytes.readUInt32BE(at) + 12
  } else if (dpi) {
    bytes[13] = 1
    bytes.writeUInt16BE(Math.min(65535, dpi), 14)
    bytes.writeUInt16BE(Math.min(65535, dpi), 16)
  }
  if (!chunks.length) return bytes
  // The worker transfers the whole result buffer. Avoid the shared Node pool.
  const out = Buffer.allocUnsafeSlow(bytes.length + chunks.reduce((n, b) => n + b.length, 0))
  let cursor = bytes.copy(out, 0, 0, at)
  for (const chunk of chunks) {
    out.set(chunk, cursor)
    cursor += chunk.length
  }
  bytes.copy(out, cursor, at)
  return out
}
