import { createCanvas, GlobalFonts, Image, ImageData } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function tile() {
  const src = createCanvas(2, 1)
  const ctx = src.getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 1, 1)
  ctx.fillStyle = 'blue'
  ctx.fillRect(1, 0, 1, 1)
  return src
}

test('pattern pixels are captured at creation and transforms at each draw', async () => {
  const src = tile()
  const dst = createCanvas(4, 2)
  const ctx = dst.getContext('2d')
  const p = ctx.createPattern(src, 'repeat')
  if (!p) throw Error('missing pattern')
  ctx.fillStyle = p
  src.width = 5
  ctx.fillRect(0, 0, 4, 1)
  ctx.save()
  p.setTransform({ m41: 1 })
  ctx.restore()
  expect(ctx.fillStyle).toBe(p)
  ctx.fillRect(0, 1, 4, 1)
  const pending = dst.encode('png')
  p.setTransform()
  expect(await pending).toEqual(dst.encodeSync('png'))
  expect([...ctx.getImageData(0, 0, 1, 2).data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
})

test('ImageData stays independent and non-repeated edges blend into transparency', () => {
  const ctx = createCanvas(4, 3).getContext('2d')
  const d = new ImageData(1, 1)
  d.data.fill(255)
  const p = ctx.createPattern(d, 'no-repeat')
  if (!p) throw Error('missing pattern')
  d.data.fill(0)
  p.setTransform({ a: 2, d: 2, e: 1 })
  ctx.fillStyle = p
  ctx.fillRect(0, 0, 4, 3)
  expect([...ctx.getImageData(0, 0, 4, 1).data].filter((_, i) => i % 4 === 3)).toEqual([48, 143, 143, 48])
})

test('a pattern survives replacing its image and retains the previous dimensions', async () => {
  const src = new Image()
  const ctx = createCanvas(4, 2).getContext('2d')
  expect(ctx.createPattern(src, 'repeat')).toBeNull()
  src.src = tile().encodeSync('png')
  const p = ctx.createPattern(src, 'repeat')
  if (!p) throw Error('missing pattern')
  await src.decode()
  src.src = createCanvas(3, 2).toDataURL()
  expect(ctx.createPattern(src, 'repeat')).toBeNull()
  await src.decode()
  ctx.fillStyle = p
  ctx.fillRect(0, 0, 4, 2)
  expect([...ctx.getImageData(1, 1, 1, 1).data]).toEqual([0, 0, 255, 255])
  expect(src.naturalWidth).toBe(3)
})

test('a pattern paints glyphs, dashed outlines and filtered rectangles', () => {
  GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Tile')
  const ctx = createCanvas(96, 72).getContext('2d')
  const p = ctx.createPattern(tile(), 'repeat')
  if (!p) throw Error('missing pattern')
  ctx.fillStyle = p
  ctx.strokeStyle = p
  ctx.font = '24px Tile'
  ctx.fillText('İz', 2, 25)
  ctx.strokeText('İz', 2, 52)
  for (const y of [0, 27]) {
    const data = ctx.getImageData(0, y, 40, 26).data
    for (const channel of [0, 2]) expect(data.some((v, i) => i % 4 === channel && v > 240)).toBe(true)
  }
  ctx.lineWidth = 2
  ctx.setLineDash([4, 4])
  ctx.strokeRect(0, 60, 80, 10)
  expect([...ctx.getImageData(2, 60, 1, 1).data]).toEqual([255, 0, 0, 255])
  expect(ctx.getImageData(6, 60, 1, 1).data[3]).toBe(0)
  ctx.filter = 'invert(1)'
  ctx.fillRect(40, 0, 8, 8)
  expect([...ctx.getImageData(40, 2, 1, 1).data]).toEqual([0, 255, 255, 255])
})

test('nearest pattern samples on texel boundaries select the preceding texel', () => {
  const ctx = createCanvas(4, 1).getContext('2d')
  const p = ctx.createPattern(tile(), 'repeat')
  if (!p) throw Error('missing pattern')
  p.setTransform({ a: 0.5 })
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = p
  ctx.fillRect(0, 0, 4, 1)
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([255, 0, 0, 255])
})

test('decoded patterns preserve fractional positions across repeated image edges', async () => {
  const src = createCanvas(2, 2)
  const source = src.getContext('2d')
  source.fillRect(0, 0, 1, 2)
  source.fillStyle = 'white'
  source.fillRect(1, 0, 1, 2)
  const image = new Image()
  image.src = src.encodeSync('png')
  await image.decode()
  for (const quality of ['low', 'medium', 'high'] as const) {
    const ctx = createCanvas(20, 4).getContext('2d')
    ctx.imageSmoothingQuality = quality
    const pattern = ctx.createPattern(image, 'repeat')
    if (!pattern) throw Error('missing pattern')
    pattern.setTransform({ a: 3, d: 3, e: 0.3 })
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, 20, 1)
    ctx.rect(0, 1, 20, 1)
    ctx.fill()
    pattern.setTransform({ a: 1, d: 1, e: 0.25 })
    ctx.fillRect(0, 2, 4, 1)
    pattern.setTransform({ a: 1, d: 1, e: 1 })
    ctx.fillRect(0, 3, 4, 1)
    const shifted = [...ctx.getImageData(0, 2, 4, 2).data].filter((_, i) => i % 4 === 0)
    expect(shifted).toEqual([63, 191, 63, 191, 255, 0, 255, 0])
    const period = [111, 31, 47, 143, 223, 207]
    const red = [...ctx.getImageData(0, 0, 20, 2).data].filter((_, i) => i % 4 === 0)
    expect(red).toEqual(Array.from({ length: 40 }, (_, i) => period[(i % 20) % 6]))
  }
})
