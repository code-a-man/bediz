import { createCanvas, getTextRenderer, Image, loadImage, setTextRenderer } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const icon =
  '<svg viewBox="0 0 4 2"><rect width="2" height="2" fill="red"/><path d="M2 0H4V2H2Z" fill="blue"/></svg>'

test('SVG images validate XML before onload and retain their own bytes', async () => {
  const im = new Image()
  const events: string[] = []
  im.onload = () => events.push('load')
  im.onerror = () => events.push('error')
  im.src = Buffer.from('<svg><g></svg>')
  await expect(im.decode()).rejects.toMatchObject({ name: 'EncodingError' })
  const bytes = Buffer.from(icon)
  im.src = bytes
  bytes.fill(0)
  await im.decode()
  expect(events).toEqual(['error', 'load'])
  expect([im.naturalWidth, im.naturalHeight]).toEqual([300, 150])
  const canvas = createCanvas(16, 8)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(im, 0, 0, 8, 4)
  ctx.drawImage(im, 8, 0, 8, 4)
  ctx.drawImage(im, 8, 0, 8, 8, 0, 4, 16, 4)
  im.src = Buffer.from('<svg/>')
  const png = await canvas.encode('png')
  const copy = createCanvas(16, 8).getContext('2d')
  copy.drawImage(await loadImage(png), 0, 0)
  expect([...copy.getImageData(11, 1, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
  expect([...copy.getImageData(1, 6, 1, 1).data]).toEqual([0, 0, 255, 255])
})

test('SVG raster size and viewport are independent and patterns keep their original viewport', async () => {
  const im = await loadImage(
    `data:image/svg+xml,${encodeURIComponent('<svg><rect width="2" height="100%" fill="red"/></svg>')}`,
  )
  const small = createCanvas(4, 4).getContext('2d')
  const large = createCanvas(8, 4).getContext('2d')
  small.drawImage(im, 0, 0, 4, 4)
  large.drawImage(im, 0, 0, 4, 4)
  expect(small.getImageData(1, 0, 1, 1).data[3]).toBe(255)
  expect(large.getImageData(1, 0, 1, 1).data[3]).toBe(0)
  const p = small.createPattern(im, 'repeat')
  im.src = Buffer.from('<svg/>')
  if (!p) throw Error('missing pattern')
  large.fillStyle = p
  large.fillRect(0, 0, 8, 4)
  expect([...large.getImageData(5, 1, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
})

test('large SVG patterns clip output without changing percentage coordinates', async () => {
  const im = await loadImage(
    Buffer.from('<svg width="20000" height="20000"><rect width="1%" height="1%" fill="blue"/></svg>'),
  )
  const c = createCanvas(320, 280).getContext('2d')
  const p = c.createPattern(im, 'repeat')
  if (!p) throw Error('missing pattern')
  c.fillStyle = p
  c.fillRect(0, 0, 320, 280)
  expect([...c.getImageData(199, 199, 2, 1).data]).toEqual([0, 0, 255, 255, 0, 0, 0, 0])
  expect(c.getImageData(0, 200, 1, 1).data[3]).toBe(0)
})

test('SVG root math sizes the viewport, drawing and pattern with or without text', async () => {
  for (const label of ['', '<text x="0" y="12">A</text>']) {
    const svg = `<svg width="calc(10px + 50%)" height="max(8px, 1em)">${label}<rect width="100%" height="100%" fill="red"/></svg>`
    const im = await loadImage(Buffer.from(svg))
    expect([im.naturalWidth, im.naturalHeight]).toEqual([15, 16])
    const ctx = createCanvas(40, 32).getContext('2d')
    ctx.drawImage(im, 0, 0)
    expect([...ctx.getImageData(14, 15, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
    const pattern = ctx.createPattern(im, 'no-repeat')
    if (!pattern) throw Error('missing pattern')
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, 40, 32)
    expect([...ctx.getImageData(14, 15, 1, 2).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
  }
})

test('sprite runs composite overlaps and keep the first draw independent of later state', async () => {
  const im = await loadImage(
    Buffer.from('<svg width="7" height="3"><rect width="7" height="3" fill="red" fill-opacity=".5"/></svg>'),
  )
  for (const positions of [
    [0, 8, 16],
    [0, 8, 3],
    [-1, 4, 19],
    [0, 8.25, 16],
  ]) {
    for (const bg of [false, true]) {
      const draw = (separate: boolean) => {
        const c = createCanvas(23, 5)
        const ctx = c.getContext('2d')
        if (bg) ctx.fillRect(0, 0, 23, 5)
        for (const x of positions) {
          if (separate) ctx.save()
          ctx.drawImage(im, x, 1, 7, 3)
          if (separate) ctx.restore()
        }
        ctx.fillStyle = 'blue'
        ctx.fillRect(15, 0, 2, 2)
        return c.data()
      }
      expect(draw(false)).toEqual(draw(true))
    }
  }
})

test.skipIf(process.platform !== 'darwin')(
  'SVG root units keep the text renderer chosen at load',
  async () => {
    const original = getTextRenderer()
    const svg = Buffer.from(
      '<svg width="3ex" height="calc(100cap / 2)"><rect width="100%" height="100%"/></svg>',
    )
    try {
      for (const mode of ['portable', 'system'] as const) {
        setTextRenderer(mode)
        const image = await loadImage(svg)
        const size = mode === 'portable' ? [21, 530] : [22, 529]
        expect([image.naturalWidth, image.naturalHeight]).toEqual(size)
        const pixels = () => {
          const c = createCanvas(30, 4)
          c.getContext('2d').drawImage(image, 0, 0)
          return c.data()
        }
        const before = pixels()
        setTextRenderer(mode === 'system' ? 'portable' : 'system')
        expect(pixels()).toEqual(before)
        const ctx = createCanvas(30, 4).getContext('2d')
        const pattern = ctx.createPattern(image, 'no-repeat')
        if (!pattern) throw Error('missing pattern')
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, 30, 4)
        expect(ctx.getImageData(21, 0, 1, 1).data[3]).toBe(mode === 'portable' ? 0 : 255)
      }
    } finally {
      setTextRenderer(original)
    }
  },
)

test('a fractionally cropped SVG combines vertical subpixel clip coverage with shape coverage', async () => {
  const image = await loadImage(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><rect width="12" height="12" fill="blue"/></svg>',
    ),
  )
  const ctx = createCanvas(18, 16).getContext('2d')
  ctx.drawImage(image, 0, 0, 24, 24, 0, 0, 16, 16)
  const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]
  expect([alpha(10, 5), alpha(5, 10), alpha(10, 10)]).toEqual([113, 128, 57])
})
