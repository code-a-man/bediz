import { createCanvas, Path2D } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('SVG paths retain complete commands and the continuation point after a syntax error', () => {
  const path = new Path2D('m1 2 3 0 v4h-3z m8 0l3 0 X 2 5')
  const copy = new Path2D(path)
  copy.lineTo(12, 6)
  expect(path.toSVGString()).toBe('M1 2L4 2L4 6L1 6L1 2ZM9 2L12 2')
  expect(copy.toSVGString()).toBe(`${path.toSVGString()}L12 6`)
  expect(new Path2D('M1 2H4L6').toSVGString()).toBe('M1 2L4 2')
  expect(new Path2D('M1 2H4\0L6 7').toSVGString()).toBe('M1 2L4 2')
  expect(new Path2D('L3 4').toSVGString()).toBe('')
})

test('SVG Path2D converts once and preserves user exceptions', () => {
  let calls = 0
  const path = new Path2D({
    toString() {
      calls++
      return 'M1 1H4V4Z'
    },
  } as unknown as string)
  expect(calls).toBe(1)
  expect(path.toSVGString()).toBe('M1 1L4 1L4 4L1 1Z')
  expect(calls).toBe(1)
  expect(new Path2D(Object.create(Path2D.prototype)).toSVGString()).toBe('')
  expect(() => new Path2D(Symbol() as unknown as string)).toThrow(
    "Failed to construct 'Path2D': Cannot convert a Symbol value to a string",
  )
  const error = new RangeError('conversion')
  expect(
    () =>
      new Path2D({
        toString() {
          throw error
        },
      } as unknown as string),
  ).toThrow(error)
})

test('SVG paths support transformed addition, clipping, async output and independent current paths', async () => {
  const canvas = createCanvas(32, 16)
  const ctx = canvas.getContext('2d')
  const path = new Path2D('M1 1H5V6H1Z')
  const pair = new Path2D(path)
  pair.addPath(path, { e: 8 })
  ctx.rect(0, 0, 1, 1)
  ctx.translate(2, 1)
  expect(ctx.isPointInPath(pair, 12, 4)).toBe(true)
  expect(ctx.isPointInStroke(pair, 3, 4)).toBe(true)
  expect(ctx.isPointInPath(pair, 8, 4)).toBe(false)
  ctx.clip(pair)
  ctx.fillRect(0, 0, 32, 16)
  expect(ctx.isPointInPath(0.5, 0.5)).toBe(true)
  expect(ctx.isPointInPath(12, 4)).toBe(false)
  const data = ctx.getImageData(0, 0, 32, 16).data
  expect(data.filter((_, i) => i % 4 === 3 && data[i] === 255)).toHaveLength(40)
  expect(await canvas.encode('png')).toEqual(canvas.encodeSync('png'))
})

test('SVG arcs and smooth curves remain usable after a round trip', () => {
  const ctx = createCanvas(64, 64).getContext('2d')
  for (const d of [
    'M10 32A20 20 0 0150 32Z',
    'M4 30Q14 0 24 30T44 30T60 30Z',
    'M4 40C4 10 20 10 24 40S50 60 60 30Z',
  ]) {
    const path = new Path2D(d)
    const copy = new Path2D(path.toSVGString())
    ctx.fill(path)
    const pixels = ctx.getImageData(0, 0, 64, 64).data
    expect(pixels.some(Boolean)).toBe(true)
    ctx.clearRect(0, 0, 64, 64)
    ctx.fill(copy)
    expect(ctx.getImageData(0, 0, 64, 64).data).toEqual(pixels)
    ctx.clearRect(0, 0, 64, 64)
  }
})

test('consecutive Path2D draws distinguish mutations, clones, transforms and the current path', async () => {
  const canvas = createCanvas(16, 4)
  const ctx = canvas.getContext('2d')
  ctx.rect(14, 0, 2, 4)
  const p = new Path2D('M0 0H2V4H0Z')
  const original = new Path2D(p)
  ctx.fill(p)
  const first = canvas.encode('png')
  const snapshot = canvas.encodeSync('png')
  p.rect(2, 0, 2, 4)
  ctx.fillStyle = 'red'
  ctx.fill(p)
  ctx.fillStyle = 'blue'
  ctx.fill(original)
  ctx.translate(4, 0)
  ctx.fillStyle = 'red'
  ctx.fill(original)
  ctx.fillStyle = 'blue'
  ctx.fill(original)
  ctx.fill()
  const row = ctx.getImageData(0, 1, 16, 1).data
  expect([...row.slice(0, 4)]).toEqual([0, 0, 255, 255])
  expect([...row.slice(8, 12)]).toEqual([255, 0, 0, 255])
  expect([...row.slice(16, 20)]).toEqual([0, 0, 255, 255])
  expect([...row.slice(24, 56)].every((v) => v === 0)).toBe(true)
  expect([...row.slice(56, 60)]).toEqual([0, 0, 255, 255])
  expect(await first).toEqual(snapshot)
})
