import {
  clearAllCache,
  createCanvas,
  GlobalFonts,
  Path2D,
  PDFDocument,
  type SKRSContext2D,
} from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function alphas(ctx: SKRSContext2D) {
  const { width, height } = ctx.canvas
  return new Set(ctx.getImageData(0, 0, width, height).data.filter((_, i) => i % 4 === 3))
}

test('antialias controls raster coverage across saves, snapshots and resets', () => {
  const ctx = createCanvas(48, 48).getContext('2d')
  expect(ctx.isContextLost()).toBe(false)
  ctx.antialias = 'gray'
  ctx.save()
  ctx.antialias = 'none'
  Reflect.set(ctx, 'antialias', 'invalid')
  expect(ctx.antialias).toBe('none')
  const path = new Path2D('M1 10L18 1L42 6L47 21L22 42L3 38Z')
  ctx.fillStyle = '#ff000080'
  ctx.fill(path)
  expect(alphas(ctx)).toEqual(new Set([0, 128]))
  ctx.restore()
  expect(ctx.antialias).toBe('gray')
  ctx.clearRect(0, 0, 48, 48)
  ctx.fill(path)
  expect(alphas(ctx).size).toBeGreaterThan(2)
  ctx.antialias = 'none'
  ctx.reset()
  expect(ctx.antialias).toBe('default')
  ctx.antialias = 'none'
  ctx.canvas.width = 20
  expect(ctx.antialias).toBe('default')
})

test('aliased clips, strokes, gradients, text and rotated bitmaps have binary coverage', () => {
  const src = createCanvas(4, 4)
  src.getContext('2d').fillRect(0, 0, 4, 4)
  const draws: ((ctx: SKRSContext2D) => void)[] = [
    (c) => {
      c.arc(20, 20, 17.6, 0, Math.PI * 2)
      c.clip()
      c.fillRect(0, 0, 40, 40)
    },
    (c) => {
      c.moveTo(1, 1)
      c.lineTo(30, 26)
      c.lineWidth = 2.5
      c.stroke()
    },
    (c) => {
      const g = c.createLinearGradient(0, 0, 8, 8)
      g.addColorStop(0, 'red')
      g.addColorStop(1, 'blue')
      c.fillStyle = g
      c.fillRect(1.3, 2.7, 6.1, 5.6)
    },
    (c) => c.fillText('Bediz', 1, 20),
    (c) => {
      c.translate(20, 20)
      c.rotate(0.55)
      c.drawImage(src, -9, -9, 18, 18)
    },
  ]
  for (const draw of draws) {
    const ctx = createCanvas(40, 40).getContext('2d')
    ctx.antialias = 'none'
    draw(ctx)
    expect(alphas(ctx)).toEqual(new Set([0, 255]))
  }
})

test('roundRect consumes iterables for both the current path and Path2D', () => {
  const ctx = createCanvas(24, 24).getContext('2d')
  function* corners() {
    yield { x: 8, y: 9 }
    yield 3
  }
  ctx.roundRect(0, 0, 24, 24, corners())
  const path = new Path2D()
  path.roundRect(0, 0, 24, 24, new Set(corners()))
  expect(ctx.isPointInPath(1, 1)).toBe(false)
  for (const [x, y] of [
    [1, 1],
    [22, 2],
    [18, 15],
    [23, 23],
  ]) {
    expect(ctx.isPointInPath(path, x, y)).toBe(ctx.isPointInPath(x, y))
  }
  expect(() => path.roundRect(0, 0, 1, 1, new Set())).toThrow(RangeError)
  expect(() => ctx.roundRect(0, 0, 1, 1, [1, 2, 3, 4, 5])).toThrow(RangeError)
})

test('Canvas and Path2D enforce argument counts and named radius exceptions', () => {
  const ctx = createCanvas(10, 10).getContext('2d')
  for (const target of [ctx, new Path2D()]) {
    expect(() => Reflect.apply(target.arc, target, [0, 0, 5, 0])).toThrow(TypeError)
    expect(() => Reflect.apply(target.moveTo, target, [1])).toThrow(TypeError)
    expect(() => Reflect.apply(target.moveTo, target, [1, undefined])).not.toThrow()
    const negative = expect.objectContaining({ name: 'IndexSizeError' })
    expect(() => target.arc(0, 0, -1, 0, 1)).toThrow(negative)
    expect(() => target.arcTo(0, 0, 1, 1, -1)).toThrow(negative)
    expect(() => target.ellipse(0, 0, 1, -1, 0, 0, 1)).toThrow(negative)
  }
  expect(() => Reflect.apply(ctx.rotate, ctx, [])).toThrow(/1 argument required/)
  expect(() => Reflect.apply(ctx.transform, ctx, [1, 0, 0, 1])).toThrow(/6 arguments required/)
  expect(() => Reflect.apply(ctx.fillRect, ctx, [1, 2, 3])).toThrow(/4 arguments required/)
})

test('cache eviction preserves queued encodes, recorded paths and fonts', async () => {
  const canvas = createCanvas(48, 48)
  const ctx = canvas.getContext('2d')
  ctx.fill(new Path2D('M1 10L18 1L42 6L47 21L22 42L3 38Z'))
  ctx.fillText('Canvas', 1, 18)
  const families = GlobalFonts.families
  expect(JSON.parse(GlobalFonts.getFamilies().toString())).toEqual(families)
  const png = canvas.encodeSync('png')
  await canvas.encode('png')
  const pending = canvas.encode('png')
  clearAllCache()
  expect(await pending).toEqual(png)
  expect(canvas.encodeSync('png')).toEqual(png)
  expect(GlobalFonts.families).toEqual(families)
})

test('PDF pages accept paths from the same package', () => {
  const doc = new PDFDocument()
  const page = doc.beginPage(10, 10)
  page.clip(new Path2D('M0 0H8V8Z'), 'evenodd')
  page.fill(new Path2D('M0 0H8V8Z'))
  doc.endPage()
  expect(doc.close().subarray(0, 4).toString()).toBe('%PDF')
})
