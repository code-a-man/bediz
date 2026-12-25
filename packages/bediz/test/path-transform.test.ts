import { createCanvas, Path2D } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

function alphaSum(ctx: ReturnType<ReturnType<typeof createCanvas>['getContext']>) {
  const { width, height } = ctx.canvas
  const data = ctx.getImageData(0, 0, width, height).data
  let sum = 0
  for (let i = 3; i < data.length; i += 4) sum += data[i]
  return sum
}

test('empty path arcTo maps its first point through a singular matrix like Blink', () => {
  const c = createCanvas(100, 60).getContext('2d')
  c.setTransform(0, 0, 0, 0, 40, 30)
  c.arcTo(10, 10, 90, 50, 5)
  c.resetTransform()
  c.lineTo(90, 5)
  c.lineTo(10, 50)
  c.fill()
  // Triangle (40,30)-(90,5)-(10,50) has exact area 125 px^2 (31875 alpha),
  // not (10,10)-(90,5)-(10,50) (1600 px^2 / 408000 alpha).
  expect(c.isPointInPath(15, 15)).toBe(false)
  expect(c.isPointInPath(40, 30)).toBe(true)
  expect(c.isPointInPath(70, 15)).toBe(true)
  expect(Math.abs(alphaSum(c) - 125 * 255)).toBeLessThanOrEqual(50)

  // Under scale(0, 1), arcTo(10, 10, ...) starts at mapped (0, 10).
  const s = createCanvas(100, 60).getContext('2d')
  s.scale(0, 1)
  s.arcTo(10, 10, 90, 50, 5)
  s.resetTransform()
  s.lineTo(90, 10)
  s.lineTo(90, 50)
  s.fill()
  expect(s.isPointInPath(5, 11)).toBe(true)
  expect(alphaSum(s)).toBe(0.5 * 90 * 40 * 255)
})

test('addPath re-reads path state after matrix getters run, including overflow invalidation', () => {
  const p = new Path2D()
  p.rect(0, 0, 10, 10)
  const q = new Path2D()
  q.rect(20, 20, 10, 10)
  expect(p.getBounds()).toEqual([0, 0, 10, 10])
  p.addPath(q, {
    get e() {
      q.transform({ a: 1e39, b: 0, c: 0, d: 1, e: 0, f: 0 })
      return 0
    },
  })
  expect(p.getBounds()).toEqual([0, 0, 0, 0])
  const ctx = createCanvas(40, 40).getContext('2d')
  ctx.fill(p)
  expect(alphaSum(ctx)).toBe(0)
})

test('transformed polygons retain browser edge coverage after the transform is reset', () => {
  const ctx = createCanvas(60, 60).getContext('2d')
  ctx.setTransform(1, 0.5, 0.25, 1, 10, 5)
  ctx.rect(0, 0, 10, 10)
  ctx.resetTransform()
  ctx.fill()
  expect(alphaSum(ctx)).toBe(22325)
  expect(ctx.getImageData(10, 5, 1, 1).data[3]).toBe(164)
})

test('a mitered contour can be continued across its closing diagonal', () => {
  const ctx = createCanvas(64, 64).getContext('2d')
  ctx.lineWidth = 2
  const path = new Path2D('M10 10H30V30Z')
  path.lineTo(63, 63)
  ctx.stroke(path)
  expect(alphaSum(ctx)).toBe(59024)
})
