import { createCanvas, Image, ImageData, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function stripes() {
  const src = createCanvas(8, 8)
  const ctx = src.getContext('2d')
  for (let x = 0; x < 8; x++) {
    ctx.fillStyle = ['red', 'lime', 'blue', 'white'][x % 4]
    ctx.fillRect(x, 0, 1, 8)
  }
  return src
}

test('smoothing quality follows WebIDL conversion, save, restore and reset', () => {
  const c = createCanvas(8, 8).getContext('2d')
  expect(c.imageSmoothingQuality).toBe('low')
  c.imageSmoothingQuality = 'medium'
  c.save()
  Reflect.set(c, 'imageSmoothingQuality', { toString: () => 'high' })
  Reflect.set(c, 'imageSmoothingQuality', 'invalid')
  expect(c.imageSmoothingQuality).toBe('high')
  expect(() => Reflect.set(c, 'imageSmoothingQuality', Symbol())).toThrow(TypeError)
  c.restore()
  expect(c.imageSmoothingQuality).toBe('medium')
  c.reset()
  expect(c.imageSmoothingQuality).toBe('low')
})

test('a decoded image and its pattern use the same level while low-quality canvas draws stay linear', async () => {
  const tile = stripes()
  const image = await loadImage(tile.encodeSync('png'))
  const c = createCanvas(12, 2).getContext('2d')
  c.drawImage(image, 0, 0, 2, 2)
  c.drawImage(tile, 2, 0, 2, 2)
  c.imageSmoothingQuality = 'medium'
  c.drawImage(tile, 4, 0, 2, 2)
  c.imageSmoothingEnabled = false
  c.drawImage(image, 6, 0, 2, 2)
  c.imageSmoothingEnabled = true
  const p = c.createPattern(image, 'repeat')
  if (!p) throw Error('missing pattern')
  p.setTransform({ a: 0.25, d: 0.25 })
  c.fillStyle = p
  c.fillRect(8, 0, 4, 2)
  const px = (x: number) => [...c.getImageData(x, 0, 1, 1).data]
  expect(px(0)).toEqual([127, 127, 127, 255])
  expect(px(2)[0]).toBe(0)
  expect(Math.abs(px(2)[1] - 127.5)).toBe(0.5)
  expect(px(2)[2]).toEqual(px(2)[1])
  expect(px(4)).toEqual(px(0))
  expect(px(6)).toEqual([0, 255, 0, 255])
  expect(px(8)).toEqual(px(0))
})

test('cached levels respect source cropping, later src replacement and pending workers', async () => {
  const tile = stripes()
  const image = new Image()
  image.src = tile.encodeSync('png')
  const dst = createCanvas(6, 2)
  const ctx = dst.getContext('2d')
  ctx.drawImage(image, 0, 0, 2, 8, 0, 0, 1, 2)
  ctx.drawImage(image, 2, 0, 2, 8, 1, 0, 1, 2)
  const first = dst.encode('png')
  const expected = dst.encodeSync('png')
  image.src = createCanvas(8, 8).encodeSync('png')
  ctx.drawImage(image, 0, 0, 2, 8, 2, 0, 1, 2)
  expect(await first).toEqual(expected)
  expect([...ctx.getImageData(0, 0, 3, 1).data]).toEqual([127, 127, 0, 255, 127, 127, 255, 255, 0, 0, 0, 0])
})

test('high quality uses cubic filtering only on a magnified canvas', async () => {
  const tile = createCanvas(3, 3)
  const data = new ImageData(3, 3)
  data.data.fill(255, 16, 20)
  tile.getContext('2d').putImageData(data, 0, 0)
  const image = await loadImage(tile.encodeSync('png'))
  const c = createCanvas(18, 9).getContext('2d')
  c.imageSmoothingQuality = 'high'
  c.drawImage(tile, 0, 0, 9, 9)
  c.drawImage(image, 9, 0, 9, 9)
  expect(c.getImageData(4, 4, 1, 1).data[3]).toBe(201)
  expect(c.getImageData(13, 4, 1, 1).data[3]).toBe(255)
})

test('axis-aligned image sampling matches fractional origins and premultiplied blends', async () => {
  const tile = createCanvas(2, 1)
  const ctx = tile.getContext('2d')
  ctx.putImageData(new ImageData(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1), 0, 0)
  const img = await loadImage(tile.encodeSync('png'))
  for (const source of [tile, img]) {
    const out = createCanvas(21, 4).getContext('2d')
    out.drawImage(source, 0.3, 0.6, 20, 2)
    const pixels = out.getImageData(0, 0, 21, 4).data
    expect([...pixels.filter((_, i) => i >= 84 && i < 168 && i % 4 === 0)]).toEqual([
      0, 0, 0, 0, 0, 0, 15, 47, 79, 95, 127, 143, 175, 207, 223, 255, 255, 255, 255, 255, 0,
    ])
    expect([...pixels.filter((_, i) => i % 4 === 3)]).toEqual([
      ...Array(21).fill(0),
      ...Array(20).fill(255),
      0,
      ...Array(20).fill(255),
      0,
      ...Array(21).fill(0),
    ])
  }
})

test('scaled rows honor clip masks, reflection, source alpha and destination color', () => {
  const src = createCanvas(3, 1)
  src
    .getContext('2d')
    .putImageData(
      new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0]), 3, 1),
      0,
      0,
    )
  const draw = (clip: boolean) => {
    const ctx = createCanvas(35, 17).getContext('2d')
    ctx.fillStyle = 'blue'
    ctx.fillRect(0, 0, 35, 17)
    if (clip) {
      ctx.beginPath()
      ctx.rect(5, 3, 21, 8)
      ctx.clip()
    }
    ctx.translate(34, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(src, 0, 1, 33, 13)
    return ctx.canvas.data()
  }
  const full = draw(false),
    cropped = draw(true)
  const blue = Buffer.from([0, 0, 255, 255])
  for (let y = 0; y < 17; y++)
    for (let x = 0; x < 35; x++) {
      const i = (y * 35 + x) * 4
      const expected = x >= 5 && x < 26 && y >= 3 && y < 11 ? full.subarray(i, i + 4) : blue
      expect(cropped.subarray(i, i + 4).equals(expected)).toBe(true)
    }
  expect([...full.subarray(4 * 35 + 132, 4 * 35 + 136)]).toEqual([255, 0, 0, 255])
  expect([...full.subarray(4 * 35 + 4, 4 * 35 + 8)]).toEqual([...blue])
})

test('drawCanvas replays transformed vectors in an isolated layer at destination resolution', () => {
  const src = createCanvas(12, 5)
  const s = src.getContext('2d')
  const pattern = (ctx: typeof s) => {
    const gradient = ctx.createLinearGradient(0, 0, 12, 0)
    gradient.addColorStop(0, '#102030')
    gradient.addColorStop(1, '#203a50')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 12, 5)
    ctx.save()
    ctx.translate(1, 1)
    ctx.clearRect(0, 0, 2, 2)
    ctx.restore()
    ctx.fillStyle = 'red'
    ctx.fillRect(5.25, 0, 0.5, 4)
  }
  pattern(s)
  const out = createCanvas(64, 32)
  const ctx = out.getContext('2d')
  ctx.fillStyle = 'lime'
  ctx.fillRect(0, 0, 64, 32)
  ctx.translate(3, 5)
  ctx.drawCanvas(src, 0, 0, 48, 20)
  src.width = 0

  const ref = createCanvas(64, 32)
  const r = ref.getContext('2d')
  r.translate(3, 5)
  r.scale(4, 4)
  pattern(r)
  r.resetTransform()
  r.globalCompositeOperation = 'destination-over'
  r.fillStyle = 'lime'
  r.fillRect(0, 0, 64, 32)
  expect(out.data().equals(ref.data())).toBe(true)
})

test('nested drawCanvas keeps source crops, the current path and the destination save stack', () => {
  const src = createCanvas(5, 4)
  const s = src.getContext('2d')
  s.fillStyle = 'blue'
  s.fillRect(0, 0, 5, 4)
  s.save()
  s.translate(2, 0)
  s.fillStyle = 'red'
  s.fillRect(0.25, 0, 0.5, 4)
  s.resetTransform()
  s.fillStyle = 'lime'
  s.fillRect(3, 1, 1, 1)

  const tile = createCanvas(12, 8)
  tile.getContext('2d').drawCanvas(src, 1, 1, 3, 2, 0, 0, 12, 8)
  const out = createCanvas(20, 14)
  const ctx = out.getContext('2d')
  ctx.rect(0, 0, 1, 1)
  ctx.save()
  ctx.translate(16, 3)
  ctx.scale(-1, 1)
  ctx.drawCanvas(tile, 0, 0)
  ctx.restore()
  expect(ctx.isPointInPath(0.5, 0.5)).toBe(true)
  ctx.fillStyle = 'red'
  ctx.fill()
  s.fillRect(0, 0, 5, 4)
  tile.width = 0
  const expected = createCanvas(20, 14)
  const r = expected.getContext('2d')
  r.fillStyle = 'blue'
  r.fillRect(4, 3, 12, 8)
  r.fillStyle = 'red'
  r.fillRect(0, 0, 1, 1)
  r.fillRect(9, 3, 2, 8)
  r.fillStyle = 'lime'
  r.fillRect(4, 3, 4, 4)
  expect(out.data().equals(expected.data())).toBe(true)
})

test('drawCanvas applies opacity once to the layer and releases stale source revisions', async () => {
  const src = createCanvas(4, 1)
  const s = src.getContext('2d')
  s.fillStyle = 'red'
  s.fillRect(0, 0, 4, 1)
  s.fillStyle = 'blue'
  s.fillRect(1, 0, 3, 1)
  const out = createCanvas(24, 1)
  const ctx = out.getContext('2d')
  ctx.fillStyle = 'lime'
  ctx.fillRect(0, 0, 24, 1)
  ctx.globalAlpha = 0.5
  ctx.drawCanvas(src, 0, 0, 8, 1)
  ctx.drawCanvas(src, 8, 0, 8, 1)
  const pending = out.encode('png')
  const sync = out.encodeSync('png')
  s.fillStyle = 'red'
  s.fillRect(0, 0, 4, 1)
  ctx.drawCanvas(src, 16, 0, 8, 1)
  const data = out.data()
  for (let x = 0; x < 24; x++) {
    const red = x < 2 || (x >= 8 && x < 10) || x >= 16
    expect([...data.subarray(x * 4, x * 4 + 4)]).toEqual(red ? [128, 126, 0, 255] : [0, 126, 128, 255])
  }
  expect(await pending).toEqual(sync)
})

test('thin canvas images retain coverage and sample the selected quality under scaling', async () => {
  const src = createCanvas(8, 8)
  const s = src.getContext('2d')
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      s.fillStyle = `rgb(${x * 30},${y * 30},${(x + y) * 15})`
      s.fillRect(x, y, 1, 1)
    }
  }
  const image = await loadImage(src.encodeSync('png'))
  for (const quality of ['low', 'medium', 'high'] as const) {
    const c = createCanvas(4, 2)
    const ctx = c.getContext('2d')
    ctx.imageSmoothingQuality = quality
    ctx.scale(0.5, 0.5)
    ctx.drawImage(src, 0, 0, 6.4, 0.4)
    ctx.drawImage(image, 0, 2, 6.4, 0.4)
    const expected =
      quality === 'low'
        ? [4, 41, 23, 50, 19, 41, 30, 50, 34, 41, 38, 50, 8, 8, 8, 9]
        : [18, 23, 21, 50, 20, 23, 22, 50, 23, 23, 23, 50, 4, 4, 4, 9]
    expect([...c.data()]).toEqual([...expected, ...Array(16).fill(0)])
  }
})

test('replaying repeated image placements preserves crop, quality, state and source snapshots', async () => {
  function scene(split: boolean) {
    const src = stripes()
    const c = createCanvas(32, 8)
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#31415c'
    ctx.fillRect(0, 0, 32, 8)
    for (let i = 0; i < 12; i++) {
      if (i === 3) ctx.imageSmoothingQuality = 'high'
      if (i === 5) ctx.globalAlpha = 0.5
      if (i === 8) src.getContext('2d').clearRect(0, 0, 4, 8)
      if (split) ctx.save()
      ctx.drawImage(src, i < 6 ? 0 : 1, 0, 7, 8, i * 2, 0, 4, 7)
      if (split) ctx.restore()
    }
    return c
  }
  const c = scene(false)
  const reference = scene(true)
  const pending = c.encode('png')
  expect(c.data()).toEqual(reference.data())
  expect(await pending).toEqual(reference.encodeSync('png'))
  expect(c.data()).toEqual(reference.data())
})
