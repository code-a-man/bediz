import { createCanvas, Image, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function icon(frames: [number, Buffer][]) {
  const table = Buffer.alloc(6 + frames.length * 16)
  table.writeUInt16LE(1, 2)
  table.writeUInt16LE(frames.length, 4)
  let offset = table.length
  for (const [i, [size, data]] of frames.entries()) {
    const at = 6 + i * 16
    table[at] = table[at + 1] = size % 256
    table.writeUInt16LE(1, at + 4)
    table.writeUInt16LE(32, at + 6)
    table.writeUInt32LE(data.length, at + 8)
    table.writeUInt32LE(offset, at + 12)
    offset += data.length
  }
  return Buffer.concat([table, ...frames.map(([, data]) => data)])
}

function png(size: number, color: string) {
  const ctx = createCanvas(size, size).getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, size, size)
  return ctx.canvas.encodeSync('png')
}

test('ICO selects the largest valid frame and handles the zero byte for 256 px', async () => {
  const image = await loadImage(
    icon([
      [32, png(32, 'blue')],
      [256, png(256, 'red')],
      [64, png(64, 'lime')],
    ]),
  )
  expect([image.width, image.height]).toEqual([256, 256])
  const ctx = createCanvas(32, 32).getContext('2d')
  ctx.drawImage(image, 0, 0, 32, 32)
  expect([...ctx.getImageData(16, 16, 1, 1).data]).toEqual([255, 0, 0, 255])
})

test('ICO preserves BGRA opacity and row order, including a missing AND plane', async () => {
  const dib = Buffer.alloc(56)
  dib.writeUInt32LE(40)
  dib.writeUInt32LE(2, 4)
  dib.writeUInt32LE(4, 8)
  dib.writeUInt16LE(1, 12)
  dib.writeUInt16LE(32, 14)
  dib.writeUInt32LE(0xff0000ff, 40)
  dib.writeUInt32LE(0x80ff0000, 48)
  const image = new Image()
  image.src = icon([
    [2, dib],
    [32, Buffer.alloc(42)],
  ])
  await image.decode()
  const ctx = createCanvas(2, 2).getContext('2d')
  ctx.drawImage(image, 0, 0)
  expect([...ctx.getImageData(0, 0, 1, 2).data]).toEqual([255, 0, 0, 128, 0, 0, 255, 255])
})

test('invalid ICO offsets and truncated entries fail decoding', async () => {
  const bytes = icon([[32, png(32, 'red')]])
  await expect(loadImage(bytes.subarray(0, -1))).rejects.toThrow()
  bytes.writeUInt32LE(0xffffffff, 18)
  await expect(loadImage(bytes)).rejects.toThrow()
})
