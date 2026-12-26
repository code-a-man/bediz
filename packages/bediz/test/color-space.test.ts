import { createCanvas, ImageData, loadImage, Path2D } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const p3 = { colorSpace: 'display-p3' } as const
const srgb = { colorSpace: 'srgb' } as const

test('the first context selects the gamut for drawing, resize and reset', () => {
  const canvas = createCanvas(2, 2)
  const ctx = canvas.getContext('2d', p3)
  expect(canvas.getContext('2d', srgb)).toBe(ctx)
  for (const reset of [
    () => {},
    () => {
      canvas.width = 4
    },
    () => {
      canvas.height = 4
    },
    () => ctx.reset(),
  ]) {
    reset()
    expect(ctx.getContextAttributes().colorSpace).toBe('display-p3')
    expect(ctx.createImageData(1, 1).colorSpace).toBe('display-p3')
    expect(ctx.createImageData(new ImageData(1, 1)).colorSpace).toBe('srgb')
    ctx.fillStyle = 'rgb(32,128,223)'
    ctx.fillRect(0, 0, 1, 1)
    expect([...canvas.data().subarray(0, 4)]).toEqual([63, 126, 216, 255])
    expect([...ctx.getImageData(0, 0, 1, 1, srgb).data]).toEqual([31, 128, 223, 255])
  }
})

test('Display P3 fills and strokes retain colors outside the sRGB gamut', () => {
  const ctx = createCanvas(7, 1).getContext('2d', p3)
  ctx.fillStyle = 'color(display-p3 1 0 0)'
  ctx.fillRect(0, 0, 1, 1)
  ctx.strokeStyle = 'color(display-p3 0 100% 0)'
  ctx.moveTo(1, 0.5)
  ctx.lineTo(2, 0.5)
  ctx.stroke()
  // Record enough polygons to exercise command packing.
  ctx.fillStyle = 'color(display-p3 1 .6 .2)'
  for (let x = 2; x < 7; x++) {
    const path = new Path2D()
    path.moveTo(x, 0)
    path.lineTo(x + 1, 0)
    path.lineTo(x + 1, 1)
    path.lineTo(x, 1)
    path.closePath()
    ctx.fill(path)
  }
  const pixels = ctx.getImageData(0, 0, 7, 1, p3).data
  expect([...pixels.slice(0, 8)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255])
  for (let i = 8; i < pixels.length; i += 4) expect([...pixels.slice(i, i + 4)]).toEqual([255, 153, 51, 255])
})

test('image data converts before premultiplication and stays independent of its source', () => {
  const ctx = createCanvas(2, 1).getContext('2d', p3)
  const data = new ImageData(new Uint8ClampedArray([32, 128, 223, 200, 255, 0, 0, 255]), 2, 1)
  ctx.putImageData(data, 0, 0)
  data.data.fill(0)
  expect([...ctx.canvas.data()]).toEqual([50, 99, 170, 200, 234, 51, 35, 255])
  expect([...ctx.getImageData(0, 0, 1, 1, srgb).data]).toEqual([33, 128, 224, 200])
  const raw = ctx.createImageData(1, 1)
  raw.data.set([32, 128, 223, 255])
  ctx.putImageData(raw, 1, 0)
  expect([...ctx.getImageData(1, 0, 1, 1).data]).toEqual([...raw.data])
  const other = createCanvas(2, 1).getContext('2d')
  other.drawImage(ctx.canvas, 0, 0)
  expect([...other.getImageData(1, 0, 1, 1).data]).toEqual([0, 130, 230, 255])
})

test('P3 PNG has a usable profile for both synchronous and worker encoders', async () => {
  const ctx = createCanvas(2, 1).getContext('2d', p3)
  ctx.fillStyle = 'rgb(32,128,223)'
  ctx.fillRect(0, 0, 2, 1)
  const png = ctx.canvas.encodeSync('png')
  expect(png.includes(Buffer.from('iCCP'))).toBe(true)
  expect(await ctx.canvas.encode('png')).toEqual(png)
  const image = await loadImage(png)
  for (const settings of [p3, srgb, p3]) {
    const target = createCanvas(2, 1).getContext('2d', settings)
    target.drawImage(image, 0, 0)
    expect([...target.getImageData(0, 0, 1, 1).data]).toEqual(
      settings === p3 ? [63, 126, 216, 255] : [31, 128, 223, 255],
    )
  }
})

test('P3 gradients convert the interpolated color and patterns retain their source gamut', () => {
  const ctx = createCanvas(5, 1).getContext('2d', p3)
  const gradient = ctx.createLinearGradient(0, 0, 5, 0)
  gradient.addColorStop(0, 'red')
  gradient.addColorStop(1, 'blue')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 5, 1)
  const middle = ctx.getImageData(2, 0, 1, 1)
  expect(middle.colorSpace).toBe('display-p3')
  expect(Math.abs(middle.data[2] - 124)).toBeLessThanOrEqual(1)
  const pattern = ctx.createPattern(
    new ImageData(new Uint8ClampedArray([32, 128, 223, 255]), 1, 1, p3),
    'repeat',
  )
  for (const settings of [srgb, p3, srgb]) {
    const target = createCanvas(1, 1).getContext('2d', settings)
    if (!pattern) throw new Error('missing pattern')
    target.fillStyle = pattern
    target.fillRect(0, 0, 1, 1)
    expect([...target.getImageData(0, 0, 1, 1).data]).toEqual(
      settings === p3 ? [32, 128, 223, 255] : [0, 130, 230, 255],
    )
  }
})

test('an invalid color space leaves the context available for a valid request', () => {
  const canvas = createCanvas(1, 1)
  const bad = { colorSpace: 'other' } as unknown as typeof p3
  expect(() => canvas.getContext('2d', bad)).toThrow(/PredefinedColorSpace/)
  const ctx = canvas.getContext('2d', p3)
  expect(ctx.getContextAttributes().colorSpace).toBe('display-p3')
  expect(() => new ImageData(1, 1, bad)).toThrow(/ImageDataSettings/)
  expect(() => ctx.getImageData(0, 0, 1, 1, bad)).toThrow(/ImageDataSettings/)
  expect(() => ctx.createImageData(1, 1, bad)).toThrow(/ImageDataSettings/)
})

test('full image writes snapshot their source and preserve the drawing state', () => {
  for (const settings of [srgb, p3]) {
    for (const w of [1, 7, 8, 9, 15, 16, 17, 127]) {
      const ctx = createCanvas(w, 3).getContext('2d', settings)
      const image = ctx.createImageData(w, 3)
      for (let i = 0; i < w * 3; i++) image.data.set([100, 60, 255, (i * 71 + 5) & 255], 4 * i)
      ctx.translate(0, 2)
      ctx.fillStyle = 'red'
      ctx.fillRect(0, 0, w, 1)
      ctx.putImageData(image, 0, 0)
      image.data.fill(0)
      const raw = ctx.canvas.data()
      for (let i = 0; i < w * 3; i++) {
        const a = (i * 71 + 5) & 255
        expect([...raw.subarray(4 * i, 4 * i + 4)]).toEqual([
          Math.round((100 * a) / 255),
          Math.round((60 * a) / 255),
          a,
          a,
        ])
      }
      ctx.fillRect(0, 0, w, 1)
      expect([...ctx.canvas.data().subarray(-4)]).toEqual(
        settings === p3 ? [234, 51, 35, 255] : [255, 0, 0, 255],
      )
    }
  }
})
