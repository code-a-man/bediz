import { readFileSync } from 'node:fs'
import { createCanvas, GlobalFonts } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

// Reuse the bundled cmap and horizontal advances. Replace the outlines
// with a Type 2 cubic whose apex is 75 units above the baseline.
function cubicFace(height: number) {
  const base = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
  const maxp = base.readUInt32BE(base.indexOf('maxp') + 8)
  const n = base.readUInt16BE(maxp + 4)
  const header = Buffer.from('010004010001010102410001010103a01100000000', 'hex')
  const index = Buffer.alloc(3 + 2 * (n + 1))
  index.writeUInt16BE(n)
  index[2] = 2
  const code = Buffer.from([139, 139, 21, 139, 139 + height, 239, 139, 139, 139 - height, 8, 14])
  for (let i = 0; i <= n; i++) index.writeUInt16BE(1 + code.length * i, 3 + i * 2)
  const data = Buffer.concat([header, index, ...Array<Buffer>(n).fill(code)])
  const pos = base.indexOf('glyf')
  base.write('OTTO')
  base.write('CFF ', pos)
  base.writeUInt32BE(base.length, pos + 8)
  base.writeUInt32BE(data.length, pos + 12)
  return Buffer.concat([base, data])
}

afterEach(() => {
  GlobalFonts.removeAll()
})

test('CFF measurement uses exact cubic extrema and stays scoped to the registered face', async () => {
  const canvas = createCanvas(40, 32)
  const c = canvas.getContext('2d')
  const face = GlobalFonts.register(cubicFace(100), 'Cubic')
  if (!face) throw Error('CFF registration failed')
  c.font = '200px Cubic'
  expect(c.measureText('A').actualBoundingBoxAscent).toBe(15)
  expect(c.measureText('AAB').actualBoundingBoxAscent).toBe(15)
  c.fillText('A', 4, 21)
  expect(GlobalFonts.remove(face)).toBe(true)
  expect(GlobalFonts.register(cubicFace(40), 'Cubic')).toBeTruthy()
  expect(c.measureText('A').actualBoundingBoxAscent).toBe(6)
  expect(c.getImageData(14, 9, 1, 1).data[3]).toBe(255)
  c.strokeText('A', 15, 29)
  expect(await canvas.encode('png')).toEqual(canvas.encodeSync('png'))
})

test('CFF registration rejects an offset outside the CharStrings INDEX', () => {
  const bytes = cubicFace(100)
  const start = bytes.readUInt32BE(bytes.indexOf('CFF ') + 8)
  bytes.writeUInt16BE(65535, start + 26)
  expect(GlobalFonts.register(bytes, 'Corrupt')).toBeNull()
})

// Reuse the bundled cmap and metrics. Every CFF2 glyph is a rectangle
// with a variable height. HVAR adds up to 80 units to each advance.
function variableCubicFace() {
  const base = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
  const n = base.readUInt16BE(base.readUInt32BE(base.indexOf('maxp') + 8) + 4)
  const words = (...values: number[]) => {
    const b = Buffer.alloc(2 * values.length)
    for (const [i, v] of values.entries()) b.writeUInt16BE(v, 2 * i)
    return b
  }
  const fvar = words(1, 0, 16, 2, 1, 20, 0, 8, 0x7767, 0x6874, 100, 0, 400, 0, 900, 0, 0, 256)
  const regions = words(1, 0, 12, 1, 0, 22, 1, 1, 0, 16384, 16384)
  const hvar = Buffer.concat([
    words(1, 0, 0, 20, 0, 52, 0, 0, 0, 0),
    regions,
    words(1, 1, 1, 0, 80, 0, 1),
    Buffer.from([0]),
  ])
  const code = Buffer.from([139, 139, 21, 239, 139, 139, 239, 239, 140, 16, 39, 139, 5])
  const index = Buffer.alloc(5 + 2 * (n + 1))
  index.writeUInt32BE(n)
  index[4] = 2
  for (let i = 0; i <= n; i++) index.writeUInt16BE(1 + code.length * i, 5 + i * 2)
  const cff = Buffer.concat([
    Buffer.from([2, 0, 5, 0, 7, 194, 17, 155, 24, 187, 12, 36, 0, 0, 0, 0]),
    words(30),
    regions,
    words(0, 0, 1, 0),
    Buffer.from([0, 0, 0, 1, 1, 1, 1]),
    index,
    ...Array<Buffer>(n).fill(code),
  ])
  base.write('OTTO')
  let offset = base.length
  for (const [oldTag, tag, data] of [
    ['glyf', 'CFF2', cff],
    ['loca', 'HVAR', hvar],
    ['STAT', 'fvar', fvar],
  ] as const) {
    const entry = base.indexOf(oldTag)
    base.write(tag, entry)
    base.writeUInt32BE(offset, entry + 8)
    base.writeUInt32BE(data.length, entry + 12)
    offset += data.length
  }
  return Buffer.concat([base, cff, hvar, fvar])
}

test('CFF2 blend and HVAR preserve each recorded instance through measurement and replay', async () => {
  const face = GlobalFonts.register(variableCubicFace(), 'VariableCubic')
  if (!face) throw Error('CFF2 registration failed')
  const canvas = createCanvas(96, 64)
  const c = canvas.getContext('2d')
  c.font = '200px VariableCubic'
  const base = c.measureText('A').width
  for (const [i, weight] of [400, 650, 900].entries()) {
    c.fontVariationSettings = `"wght" ${weight}`
    const m = c.measureText('A')
    expect(m.width).toBeCloseTo(base + 8 * i, 3)
    expect(m.actualBoundingBoxAscent).toBe(20 + 10 * i)
    c.fillText('A', i * 32, 50)
  }
  GlobalFonts.remove(face)
  for (let i = 0; i < 3; i++) {
    const top = 30 - 10 * i
    const pixels = c.getImageData(i * 32 + 8, top - 1, 1, 2).data
    expect(pixels[3]).toBe(0)
    expect(pixels[7]).toBe(255)
  }
  expect(await canvas.encode('png')).toEqual(canvas.encodeSync('png'))
})
