import { inflateSync } from 'node:zlib'
import { createCanvas } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function context(width = 1, height = 1, alpha = true) {
  return createCanvas(width, height).getContext('2d', { colorType: 'float16', alpha })
}

const float = { pixelFormat: 'rgba-float32' } as const
const half = { pixelFormat: 'rgba-float16' } as const

function stored(ctx: ReturnType<typeof context>) {
  const bytes = ctx.canvas.data()
  return Array.from(new Float16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2))
}

test('Float16 keeps premultiplied sub-byte values across writes, reads and repeated paints', () => {
  const ctx = context()
  const image = ctx.createImageData(1, 1, float)
  image.data.set([0.125, 0.5, 0.875, 0.375])
  ctx.putImageData(image, 0, 0)
  image.data.fill(0)
  expect(stored(ctx)).toEqual([0.046875, 0.1875, 0.328125, 0.375])
  expect([...ctx.getImageData(0, 0, 1, 1, float).data]).toEqual([0.125, 0.5, 0.875, 0.375])
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([32, 128, 223, 96])
  ctx.globalAlpha = 0.12345
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 1, 1)
  expect(stored(ctx)).toEqual([0.16455078125, 0.164306640625, 0.28759765625, 0.4521484375])
  ctx.fillRect(0, 0, 1, 1)
  expect(stored(ctx)).toEqual([0.267578125, 0.14404296875, 0.252197265625, 0.52001953125])
  ctx.clearRect(0, 0, 1, 1)
  expect(stored(ctx)).toEqual([0, 0, 0, 0])
  ctx.canvas.width = 2
  image.data.set([0.875, 0.25, 0.5, 0.25])
  ctx.putImageData(image, 1, 0)
  ctx.globalCompositeOperation = 'destination-atop'
  ctx.globalAlpha = 0.61234
  ctx.fillStyle = '#abc'
  ctx.fillRect(1, 0, 1, 1)
  expect(stored(ctx)).toEqual([0, 0, 0, 0, 0.440185546875, 0.375, 0.444091796875, 0.6123046875])
})

test('Float16 transfers round before association, clip dirty rectangles and preserve extended channels', () => {
  const ctx = context(3)
  const image = ctx.createImageData(3, 1, float)
  image.data.set([0.312345, 0.456789, 0.8741, 0.65, 1.75, -0.25, 0.5, 1, 1, 0, 0, 1])
  ctx.putImageData(image, 1, 0, 2, 0, -2, 1)
  expect(stored(ctx)).toEqual([
    0, 0, 0, 0, 0.202880859375, 0.296875, 0.56787109375, 0.64990234375, 1.75, -0.25, 0.5, 1,
  ])
  const read = ctx.getImageData(4, 0, -2, 1, half)
  expect(read.data).toBeInstanceOf(Float16Array)
  expect([...read.data]).toEqual([1.75, -0.25, 0.5, 1, 0, 0, 0, 0])
  ctx.putImageData(read, -1, 0)
  expect([...ctx.getImageData(2, 0, 1, 1).data]).toEqual([255, 0, 128, 255])
})

test('Float16 gradients and canvas snapshots retain precision under scaling and clipping', () => {
  const src = context(3)
  const gradient = src.createLinearGradient(0, 0, 3, 0)
  gradient.addColorStop(0, 'black')
  gradient.addColorStop(1, 'white')
  src.fillStyle = gradient
  src.fillRect(0, 0, 3, 1)
  const ctx = context(6)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(src.canvas, 0, 0, 6, 1)
  src.clearRect(0, 0, 3, 1)
  ctx.rect(3, 0, 3, 1)
  ctx.clip()
  ctx.globalCompositeOperation = 'copy'
  ctx.fillStyle = 'red'
  ctx.fillRect(3, 0, 2, 1)
  expect(stored(ctx).filter((_, i) => i % 4 === 0)).toEqual([
    Math.f16round(1 / 6),
    Math.f16round(1 / 6),
    0.5,
    1,
    1,
    0,
  ])
  expect(stored(ctx).at(-1)).toBe(0)
})

test('Float16 alpha:false writes and clears keep their own storage rules', () => {
  const ctx = context(1, 1, false)
  expect(stored(ctx)).toEqual([0, 0, 0, 1])
  const image = ctx.createImageData(1, 1, half)
  image.data.set([0.125, 0.5, 0.875, 0.375])
  ctx.putImageData(image, 0, 0)
  expect(stored(ctx)).toEqual([...image.data])
  ctx.clearRect(0, 0, 1, 1)
  expect(stored(ctx)).toEqual([0, 0, 0, 1])
})

test('Float16 brightness preserves identity and bounds extended channels before byte filtering', () => {
  const src = context(2, 1, false)
  const image = src.createImageData(2, 1, float)
  image.data.set([0.875, 0.5, 0.125, 0.25, 0.8, 0.8, 0.8, 0.25])
  src.putImageData(image, 0, 0)
  function draw(filter: string) {
    const dst = context(2)
    dst.filter = filter
    dst.drawImage(src.canvas, 0, 0)
    return dst
  }
  expect(stored(draw('brightness(100%)'))).toEqual(stored(draw('none')))
  const dim = draw('brightness(75%)').getImageData(0, 0, 2, 1).data
  expect([...dim]).toEqual([191, 191, 96, 64, 191, 191, 191, 64])
})

test('Float16 PNG exports use straight channels before rounding and retain the submitted frame', async () => {
  const ctx = context()
  const image = ctx.createImageData(1, 1, half)
  image.data.set([0.125, 0.5, 0.875, 0.125])
  ctx.putImageData(image, 0, 0)
  const written = ctx.canvas.encode('png')
  const sync = ctx.canvas.encodeSync('png')
  ctx.reset()
  expect(await written).toEqual(sync)
  // The first PNG sample has no neighbors, so its bytes are independent of the row filter.
  const idat = sync.indexOf('IDAT')
  const row = inflateSync(sync.subarray(idat + 4, idat + 4 + sync.readUInt32BE(idat - 4)))
  expect([...row.subarray(1)]).toEqual([32, 128, 223, 32])
})
