import { createCanvas, Image, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function quadrants() {
  const ctx = createCanvas(48, 32).getContext('2d')
  for (const [i, color] of ['red', 'lime', 'blue', 'white'].entries()) {
    ctx.fillStyle = color
    ctx.fillRect((i % 2) * 24, (i >> 1) * 16, 24, 16)
  }
  return ctx.canvas.encodeSync('jpeg', 100)
}

function tagged(jpeg: Buffer, orientation: number) {
  // APP1 with a little-endian TIFF directory containing a single SHORT.
  const app = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000000000000000000', 'hex')
  app.writeUInt16LE(orientation, 28)
  return Buffer.concat([jpeg.subarray(0, 2), app, jpeg.subarray(2)])
}

function corners(image: Image, divisor: number) {
  const w = image.width / divisor
  const h = image.height / divisor
  const ctx = createCanvas(w, h).getContext('2d')
  ctx.drawImage(image, 0, 0, w, h)
  let colors = ''
  for (const y of [h / 4, (3 * h) / 4]) {
    for (const x of [w / 4, (3 * w) / 4]) {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data
      colors += r > 128 ? (g > 128 ? 'w' : 'r') : g > 128 ? 'g' : b > 128 ? 'b' : '?'
    }
  }
  return colors
}

test('JPEG orientation applies before sizing, thumbnail reduction and full-size drawing', async () => {
  const jpeg = quadrants()
  const expected = ['rgbw', 'grwb', 'wbgr', 'bwrg', 'rbgw', 'brwg', 'wgbr', 'gwrb']
  for (const [i, colors] of expected.entries()) {
    const image = await loadImage(tagged(jpeg, i + 1))
    const size = i < 4 ? [48, 32] : [32, 48]
    expect([image.naturalWidth, image.naturalHeight]).toEqual(size)
    expect([image.width, image.height]).toEqual(size)
    expect(corners(image, 4)).toBe(colors)
    expect(corners(image, 1)).toBe(colors)
  }
})

test('invalid JPEG orientation metadata leaves the original raster intact', async () => {
  const bytes = tagged(quadrants(), 6)
  bytes.writeUInt32LE(0xffffffff, 16)
  const image = new Image()
  image.src = bytes
  await image.decode()
  expect([image.width, image.height]).toEqual([48, 32])
  expect(corners(image, 1)).toBe('rgbw')
})
