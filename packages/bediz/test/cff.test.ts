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
