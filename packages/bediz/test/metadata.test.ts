import { crc32 } from 'node:zlib'
import { createCanvas, type ImageMetadata } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const tags: ImageMetadata = {
  resolution: 144.9,
  title: 'Café',
  author: 'Test author',
  description: 'London & <東京>',
  copyright: '© 2026',
  software: 'Studio',
  comment: 'α\0β',
}

function pngChunks(bytes: Buffer) {
  const chunks: [string, Buffer][] = []
  for (let offset = 8; offset < bytes.length; ) {
    const end = offset + 8 + bytes.readUInt32BE(offset)
    expect(bytes.readUInt32BE(end)).toBe(crc32(bytes.subarray(offset + 4, end)))
    chunks.push([bytes.toString('ascii', offset + 4, offset + 8), bytes.subarray(offset + 8, end)])
    offset = end + 4
  }
  return chunks
}

test('PNG preserves the profile, compression and filters and writes metadata before IDAT', async () => {
  const canvas = createCanvas(16, 4)
  canvas.getContext('2d', { colorSpace: 'display-p3' }).fillRect(0, 0, 8, 4)
  const settings = { compressionLevel: 1, filters: 8 }
  const options = { ...tags, ...settings }
  const bytes = canvas.encodeSync('png', options)
  expect(canvas.toBuffer('image/png', options)).toEqual(bytes)
  const pending = canvas.encode('png', options)
  options.author = 'Changed'
  expect(await pending).toEqual(bytes)

  const chunks = pngChunks(bytes)
  expect(chunks.slice(2, 9)).toEqual([
    ['pHYs', Buffer.from('000016250000162501', 'hex')],
    ['tEXt', Buffer.from('Title\0Café', 'latin1')],
    ['tEXt', Buffer.from('Author\0Test author')],
    ['iTXt', Buffer.from('Description\0\0\0\0\0London & <東京>')],
    ['tEXt', Buffer.from('Copyright\0© 2026', 'latin1')],
    ['tEXt', Buffer.from('Software\0Studio')],
    ['iTXt', Buffer.from('Comment\0\0\0\0\0αβ')],
  ])
  expect([...chunks.slice(0, 2), ...chunks.slice(9)]).toEqual(pngChunks(canvas.encodeSync('png', settings)))
})

test('JPEG writes JFIF density, escaped XMP and UTF-8 comment without recompressing pixels', async () => {
  const canvas = createCanvas(8, 8)
  const options = { ...tags, quality: 32 }
  const sync = canvas.encodeSync('jpeg', options)
  expect(await canvas.encode('jpeg', options)).toEqual(sync)
  const bytes = canvas.toBuffer('image/jpeg', options)
  expect(bytes).toEqual(canvas.encodeSync('jpeg', { ...tags, quality: 92 }))
  expect(bytes.subarray(13, 18)).toEqual(Buffer.from([1, 0, 144, 0, 144]))
  expect(bytes.readUInt16BE(20)).toBe(0xffe1)
  const end = 22 + bytes.readUInt16BE(22)
  const xmp = bytes.toString('utf8', 24, end)
  expect(xmp).toMatch(/^http:\/\/ns.adobe.com\/xap\/1.0\/\0/)
  expect(xmp).toContain('>Café</rdf:li>')
  expect(xmp).toContain('<dc:creator><rdf:Seq><rdf:li>Test author')
  expect(xmp).toContain('London &amp; &lt;東京&gt;')
  expect(xmp).toContain('>© 2026</rdf:li>')
  expect(xmp).toContain('<xmp:CreatorTool>Studio</xmp:CreatorTool>')
  expect(bytes.readUInt16BE(end)).toBe(0xfffe)
  const next = end + 2 + bytes.readUInt16BE(end + 2)
  expect(bytes.toString('utf8', end + 4, next)).toBe('αβ')
  expect(sync.subarray(next)).toEqual(canvas.encodeSync('jpeg', 32).subarray(20))
})

test('empty metadata stays byte-identical and JPEG segment limits use encoded bytes', () => {
  const canvas = createCanvas(2, 2)
  for (const resolution of [0.5, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const empty = { resolution, title: '', comment: '\0' }
    expect(canvas.encodeSync('jpeg', empty)).toEqual(canvas.encodeSync('jpeg'))
    expect(canvas.encodeSync('png', empty)).toEqual(canvas.encodeSync('png'))
  }
  expect(canvas.encodeSync('jpeg', { resolution: 65536 }).readUInt16BE(14)).toBe(65535)
  expect(pngChunks(canvas.encodeSync('png', { resolution: 1e9 }))[1][1].readUInt32BE()).toBe(0x7fffffff)
  expect(() => canvas.toBuffer('image/jpeg', { comment: 'α'.repeat(32767) })).toThrow(RangeError)
  expect(() => canvas.encode('jpeg', { comment: 'α'.repeat(32767) })).toThrow(RangeError)
  expect(() => canvas.encodeSync('jpeg', { title: '&'.repeat(14000) })).toThrow(RangeError)
})
