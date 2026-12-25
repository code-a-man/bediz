import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, deflateSync } from 'node:zlib'
import { createCanvas, GlobalFonts } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

const ttf = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')

function base128(v: number) {
  const out = [v & 127]
  while (v >= 128) {
    v >>>= 7
    out.unshift(128 | (v & 127))
  }
  return Buffer.from(out)
}

// Wrap the same TrueType tables without a glyph transform.
function wrap(version: number) {
  const n = ttf.readUInt16BE(4)
  const header = Buffer.alloc(version === 1 ? 44 : 48)
  header.write(version === 1 ? 'wOFF' : 'wOF2')
  header.writeUInt32BE(65536, 4)
  header.writeUInt16BE(n, 12)
  header.writeUInt32BE(ttf.length, 16)
  const entries = [header]
  const tables = []
  let offset = 44 + n * 20
  for (let i = 0; i < n; i++) {
    const pos = 12 + i * 16
    const tag = ttf.subarray(pos, pos + 4)
    const start = ttf.readUInt32BE(pos + 8)
    const size = ttf.readUInt32BE(pos + 12)
    const table = ttf.subarray(start, start + size)
    if (version === 2) {
      const flags = ['glyf', 'loca'].includes(tag.toString()) ? 255 : 63
      entries.push(Buffer.from([flags]), tag, base128(size))
      tables.push(table)
    } else {
      const z = deflateSync(table)
      const part = z.length < size ? z : table
      const entry = Buffer.alloc(20)
      tag.copy(entry)
      entry.writeUInt32BE(offset, 4)
      entry.writeUInt32BE(part.length, 8)
      entry.writeUInt32BE(size, 12)
      entry.writeUInt32BE(ttf.readUInt32BE(pos + 4), 16)
      entries.push(entry)
      const pad = Buffer.alloc(-part.length & 3)
      tables.push(part, pad)
      offset += part.length + pad.length
    }
  }
  if (version === 2) {
    const stream = brotliCompressSync(Buffer.concat(tables))
    header.writeUInt32BE(stream.length, 20)
    entries.push(stream, Buffer.alloc(-stream.length & 3))
  } else entries.push(...tables)
  const result = Buffer.concat(entries)
  result.writeUInt32BE(result.length, 8)
  return result
}

const fonts = [wrap(1), wrap(2)]
afterEach(() => {
  GlobalFonts.removeAll()
})

function draw(name: string) {
  const c = createCanvas(300, 65)
  const ctx = c.getContext('2d')
  ctx.font = `bold 36px ${name}`
  const text = 'Çağrı AV #28'
  ctx.fillText(text, 5, 46)
  return [ctx.measureText(text).width, c.data()]
}

test('WOFF and WOFF2 match the original face and retain immutable registration bytes', () => {
  expect(GlobalFonts.register(ttf, 'Original')).toBeTruthy()
  const expected = draw('Original')
  for (const [i, bytes] of fonts.entries()) {
    const copy = Buffer.from(bytes)
    const key = GlobalFonts.register(copy, `Wrapped${i}`)
    expect(key).toBeTruthy()
    expect(GlobalFonts.register(bytes)).toBe(key)
    copy.fill(0)
    expect(GlobalFonts.register(copy)).toBeNull()
    expect(draw(`Wrapped${i}`)).toEqual(expected)
  }
})

test('web fonts use signatures for decoding and mixed case suffixes for directory scans', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bediz-woff-'))
  try {
    writeFileSync(join(dir, 'a.Woff2'), fonts[0])
    writeFileSync(join(dir, 'b.WOFF'), fonts[1])
    expect(GlobalFonts.loadFontsFromDir(dir)).toBe(2)
    expect(GlobalFonts.registerFromPath(join(dir, 'b.WOFF'), 'Web')).toBeTruthy()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reject truncated, oversized and corrupt web fonts without registering an alias', () => {
  for (const [i, bytes] of fonts.entries()) {
    const bad = Buffer.from(bytes)
    bad.writeUInt32BE(0xffffffff, i ? 20 : 56)
    expect(GlobalFonts.register(bad, 'Bad')).toBeNull()
    expect(GlobalFonts.register(bytes.subarray(0, -4), 'Bad')).toBeNull()
    const broken = Buffer.from(bytes)
    broken.fill(0, Math.floor(bytes.length / 2))
    expect(GlobalFonts.register(broken, 'Bad')).toBeNull()
    expect(GlobalFonts.has('Bad')).toBe(false)
  }
})

test('large font recordings retain page snapshots across page additions and fallback to the full face', async () => {
  const labels = ['AV É', 'Şğİ', 'Ω', '😀', 'Ж', 'A Ş Ω 😀 Ж', 'AV']
  function record(name: string) {
    const c = createCanvas(340, 310)
    const ctx = c.getContext('2d')
    ctx.font = `bold 32px ${name}`
    for (const [i, label] of labels.entries()) {
      ctx.fillText(label, 10, 40 + 42 * i)
      ctx.strokeText(label, 180, 40 + 42 * i)
    }
    return c
  }
  expect(GlobalFonts.register(ttf, 'Full')).toBeTruthy()
  const expected = record('Full').encodeSync('png')
  expect(GlobalFonts.register(Buffer.concat([ttf, Buffer.alloc(1048576)]), 'Large')).toBeTruthy()
  const large = record('Large')
  GlobalFonts.removeAll()
  expect(large.encodeSync('png')).toEqual(expected)
  expect(await large.encode('png')).toEqual(expected)
})
