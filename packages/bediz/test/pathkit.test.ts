import { createCanvas, FillType, Path2D, PathOp, StrokeCap, StrokeJoin } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('path bounds are independent copies and are invalidated by edits and append', () => {
  const p = new Path2D()
  expect(p.computeTightBounds()).toEqual([0, 0, 0, 0])
  p.moveTo(10, 7)
  expect(p.getBounds()).toEqual([10, 7, 10, 7])
  p.quadraticCurveTo(30, 67, 50, 7)
  expect(p.getBounds()).toEqual([10, 7, 50, 67])
  const tight = p.computeTightBounds()
  expect(tight).toEqual([10, 7, 50, 37])
  tight[3] = 99
  expect(p.computeTightBounds()[3]).toBe(37)
  const copy = new Path2D(p)
  p.addPath(new Path2D('M1 1H4V6Z'), { e: 60 })
  expect(p.computeTightBounds()).toEqual([10, 1, 64, 37])
  expect(copy.computeTightBounds()).toEqual([10, 7, 50, 37])
  expect(new Path2D('M0 0A10 10 0 0 1 20 0').getBounds()).toEqual([0, -10, 20, 0])
})

test('transform mutates the existing geometry and affects neither later commands nor prior draws', () => {
  const path = new Path2D('M0 0H4V4H0Z')
  const ctx = createCanvas(16, 8).getContext('2d')
  ctx.fill(path)
  expect(path.transform({ a: 1, b: 0, c: 0.5, d: 1, e: 7, f: 2 })).toBe(path)
  expect(path.getBounds()).toEqual([7, 2, 13, 6])
  expect(ctx.isPointInPath(path, 9, 4)).toBe(true)
  expect(ctx.isPointInPath(path, 1, 1)).toBe(false)
  path.lineTo(0, 7)
  expect(path.getBounds()).toEqual([0, 2, 13, 7])
  expect(ctx.getImageData(1, 1, 1, 1).data[3]).toBe(255)
  expect(ctx.getImageData(9, 4, 1, 1).data[3]).toBe(0)
  expect(() => path.transform({} as DOMMatrix)).toThrow('Missing field `a`')
})

test('fill types copy independently and point queries honor all four explicit rules', () => {
  const path = new Path2D('M1 1H10V10H1ZM3 3H8V8H3Z')
  expect(path.getFillTypeString()).toBe('nonzero')
  path.setFillType(FillType.EvenOdd)
  const copy = new Path2D(path)
  expect(copy.getFillTypeString()).toBe('evenodd')
  expect(copy.equals(path)).toBe(true)
  expect(path.isPointInPath(4, 4)).toBe(true)
  expect(Object.values(FillType).map((type) => path.isPointInPath(4, 4, type))).toEqual([
    true,
    false,
    false,
    true,
  ])
  expect(path.getFillType()).toBe(FillType.EvenOdd)
  const ctx = createCanvas(12, 12).getContext('2d')
  ctx.fill(path)
  expect(path.getFillType()).toBe(FillType.Winding)
  expect(copy.equals(path)).toBe(false)
  ctx.clip(path, 'evenodd')
  expect(path.equals(copy)).toBe(true)
  expect(() => path.setFillType(4 as FillType)).toThrow('does not match any variant')
  expect(path.equals(copy)).toBe(true)
  copy.closePath()
  copy.lineTo(11, 11)
  expect(path.equals(copy)).toBe(false)
})

test('equality uses geometry and verb types, including implicit close edges', () => {
  const a = new Path2D('M0 0H10V10Z')
  const b = new Path2D()
  b.moveTo(0, 0)
  b.lineTo(10, 0)
  b.lineTo(10, 10)
  b.closePath()
  expect(a.equals(b)).toBe(true)
  expect(a.equals(new Path2D('M0 0H10V10L0 0Z'))).toBe(false)
  expect(new Path2D('M0 0Q3 6 6 0').equals(new Path2D('M0 0C2 4 4 4 6 0'))).toBe(false)
})

test('consecutive moves replace the current point but a pending move still distinguishes paths', () => {
  const p = new Path2D('M9 9M1 1L2 2')
  expect(p.equals(new Path2D('M1 1L2 2'))).toBe(true)
  p.moveTo(8, 8)
  expect(p.equals(new Path2D('M1 1L2 2'))).toBe(false)
  p.addPath(new Path2D('M4 4L6 6'))
  expect(p.equals(new Path2D('M1 1L2 2M4 4L6 6'))).toBe(true)
})

test('long SVG bounds use the same geometry before and after an identity transform', () => {
  const p = new Path2D('M27 27A40 25 30 1 1 68 77L12 6Z'.repeat(300))
  const box = p.getBounds()
  expect(box[2]).toBeCloseTo(128.1108, 3)
  expect(p.computeTightBounds()[2]).toBeCloseTo(97.7377, 3)
  p.transform({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
  expect(p.getBounds()).toEqual(box)
})

test('addPath rejects foreign receivers before inspecting either argument', () => {
  expect(() => Path2D.prototype.addPath.call({} as Path2D, new Path2D())).toThrow('Illegal invocation')
})

test('trim and stroke invalidate bounds while earlier drawings and copies keep their geometry', () => {
  const ctx = createCanvas(16, 12).getContext('2d')
  const p = new Path2D('M2 6H14')
  p.setFillType(FillType.EvenOdd)
  const copy = new Path2D(p)
  expect(p.getBounds()).toEqual([2, 6, 14, 6])
  ctx.stroke(p)
  expect(p.trim(0.25, 0.75)).toBe(p)
  expect(p.getFillType()).toBe(FillType.Winding)
  expect(p.getBounds()).toEqual([5, 6, 11, 6])
  expect(p.stroke({ width: 4, cap: StrokeCap.Round })).toBe(p)
  expect(p.computeTightBounds()).toEqual([3, 4, 13, 8])
  expect(copy.getBounds()).toEqual([2, 6, 14, 6])
  expect(ctx.isPointInPath(p, 4, 6)).toBe(true)
  expect(ctx.getImageData(2, 6, 1, 1).data[3]).toBeGreaterThan(0)
})

test('dash joins across a closed seam and round preserves short sides', () => {
  const p = new Path2D('M0 0H10V10H0Z')
  expect(p.dash(7, 2, 0)).toBe(p)
  expect(p.toSVGString()).toBe('M9 0L10 0L10 6M10 8L10 10L5 10M3 10L0 10L0 6M0 4L0 0L7 0')
  const q = new Path2D('M1 1H2V2H1Z')
  expect(q.round(2)).toBe(q)
  expect(q.toSVGString()).toBe('M1.5 1Q2 1 2 1.5Q2 2 1.5 2Q1 2 1 1.5Q1 1 1.5 1Z')
})

test('bevel stroke leaves a hole and round caps end at the first tangent', () => {
  const ctx = createCanvas(160, 96).getContext('2d')
  const p = new Path2D('M2 1H10V7H2Z')
  expect(() => p.stroke({ cap: 3 as StrokeCap })).toThrow('does not match any variant')
  expect(() => p.stroke()).toThrow(TypeError)
  p.stroke({ width: 2, join: StrokeJoin.Bevel })
  expect(p.toSVGString()).toBe('M2 0L10 0L11 1L11 7L10 8L2 8L1 7L1 1L2 0ZM3 2L3 6L9 6L9 2L3 2Z')
  expect(ctx.isPointInPath(p, 5, 4)).toBe(false)
  const turn = new Path2D('M74 54.45L68 56.1L114 35.2')
  ctx.fill(turn.stroke({ width: 31.25, cap: StrokeCap.Round, join: StrokeJoin.Bevel }))
  expect(ctx.getImageData(61, 46, 1, 1).data[3]).toBe(0)
})

test('Boolean operations snapshot both paths and reset cached bounds', () => {
  const p = new Path2D('M0 20L10 10L20 20Z')
  const q = new Path2D('M10 20L20 10L30 20Z')
  const ctx = createCanvas(32, 24).getContext('2d')
  ctx.fill(p)
  expect(p.getBounds()).toEqual([0, 10, 20, 20])
  expect(p.op(q, PathOp.Union)).toBe(p)
  expect(p.getBounds()).toEqual([0, 10, 30, 20])
  expect(q.toSVGString()).toBe('M10 20L20 10L30 20L10 20Z')
  q.rect(30, 0, 1, 1)
  expect(p.toSVGString()).toBe('M10 10L0 20L30 20L20 10L15 15L10 10Z')
  expect(ctx.getImageData(23, 18, 1, 1).data[3]).toBe(0)
  ctx.fill(p)
  expect(ctx.getImageData(23, 18, 1, 1).data[3]).toBe(255)
  expect(p.op(p, PathOp.Xor).toSVGString()).toBe('')
})

test('a clip crossing the outer contour and a hole keeps PathKit winding for each ring', () => {
  const ctx = createCanvas(32, 32).getContext('2d')
  const clip = new Path2D()
  clip.rect(13, 12, 16, 16)
  for (const shape of ['M3 4L25 5Q30 22 20 25L4 24ZM9 8L10 19L16 9Z', 'M3 4H25V25H3ZM9 8V19H16V8Z']) {
    for (const op of [PathOp.Union, PathOp.Xor]) {
      const p = new Path2D(shape).op(clip, op)
      const union = op === PathOp.Union
      expect(ctx.isPointInPath(p, 11.25, 11.25, 'evenodd')).toBe(false)
      expect(ctx.isPointInPath(p, 17.25, 17.25, 'evenodd')).toBe(union)
      ctx.clearRect(0, 0, 32, 32)
      ctx.fill(p)
      for (const xy of [11, 17]) {
        expect(ctx.isPointInPath(p, xy + 0.25, xy + 0.25)).toBe(union)
        expect(ctx.getImageData(xy, xy, 1, 1).data[3]).toBe(union ? 255 : 0)
      }
    }
  }
})

test('Boolean operations respect parity and inverse fill types on each operand', () => {
  const types = Object.values(FillType)
  for (const left of types) {
    for (const right of types) {
      for (const op of Object.values(PathOp)) {
        const a = new Path2D('M1 1H11V11H1ZM2 2H4V4H2Z')
        const b = new Path2D('M6 6H16V16H6ZM12 12H14V14H12Z')
        a.setFillType(left)
        b.setFillType(right)
        const p = new Path2D(a).op(b, op)
        for (const x of [0, 3, 5, 8, 13, 15]) {
          const u = a.isPointInPath(x, x, left)
          const v = b.isPointInPath(x, x, right)
          const expected = [u && !v, u && v, u || v, u !== v, !u && v][op]
          expect(p.isPointInPath(x, x, p.getFillType())).toBe(expected)
          if (x === 0) expect(p.getFillType()).toBe(expected ? FillType.InverseEvenOdd : FillType.EvenOdd)
        }
      }
    }
  }
})

test('winding conversion preserves nested holes and curve controls', () => {
  const p = new Path2D('M0 0H30V30H0ZM10 10C12 6 16 6 20 10V20H10Z')
  p.setFillType(FillType.InverseEvenOdd)
  expect(p.asWinding()).toBe(p)
  expect(p.getFillType()).toBe(FillType.InverseWinding)
  expect(p.toSVGString()).toBe('M0 0L30 0L30 30L0 30L0 0ZM10 20L20 20L20 10C16 6 12 6 10 10L10 20Z')
  expect(p.simplify()).toBe(p)
  expect(p.getFillType()).toBe(FillType.InverseEvenOdd)
  expect(p.isPointInPath(15, 15, p.getFillType())).toBe(true)
  expect(p.isPointInPath(5, 5, p.getFillType())).toBe(false)
})

test('invalid Boolean arguments do not change the receiver', () => {
  const p = new Path2D('M1 1H5V4Z')
  const copy = new Path2D(p)
  expect(() => p.op({} as Path2D, PathOp.Union)).toThrow('Failed to recover')
  expect(() => p.op(copy, 5 as PathOp)).toThrow('does not match any variant')
  expect(() => p.op(copy, undefined as unknown as PathOp)).toThrow('NumberExpected')
  expect(p.equals(copy)).toBe(true)
})

test('the returned evenodd rule keeps nested Boolean holes until converted to winding', () => {
  for (const op of [PathOp.Difference, PathOp.Xor]) {
    const outer = new Path2D('M0 0H10V10H0Z')
    const inner = new Path2D('M2 2H8V8H2Z')
    const p = outer.op(inner, op)
    expect(p.isPointInPath(5, 5)).toBe(true)
    expect(p.isPointInPath(5, 5, p.getFillType())).toBe(false)
    expect(p.asWinding().isPointInPath(5, 5)).toBe(false)
  }
})

test('mixed line runs keep subpaths and resource indices across worker snapshots', async () => {
  const canvas = createCanvas(18, 10)
  const ctx = canvas.getContext('2d')
  const path = new Path2D()
  for (const [row, count] of [11, 12, 13].entries()) {
    const y = row * 3
    path.moveTo(1, y)
    for (let x = 1; x <= count - 2; x++) path.lineTo(1 + x, y)
    path.lineTo(count - 1, y + 2)
    path.lineTo(1, y + 2)
    path.closePath()
  }
  ctx.fill(path)
  const pixel = ctx.createImageData(1, 1)
  pixel.data.set([42, 73, 91, 255])
  ctx.putImageData(pixel, 17, 9)
  const pending = canvas.encode('png')
  const data = ctx.getImageData(0, 0, 18, 10).data
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 18; x++) {
      const inside = y % 3 < 2 && x >= 1 && x < 10 + Math.floor(y / 3)
      expect(data[(y * 18 + x) * 4 + 3]).toBe(inside ? 255 : 0)
    }
  }
  expect([...data.slice(-4)]).toEqual([42, 73, 91, 255])
  expect(await pending).toEqual(canvas.encodeSync('png'))
})

test('long line sequences preserve edits, subpaths and worker snapshots', async () => {
  const path = new Path2D()
  const canvas = createCanvas(100, 40)
  const ctx = canvas.getContext('2d')
  for (const y of [2, 18]) {
    path.moveTo(1.25, y)
    for (let i = 1; i <= 80; i++) path.lineTo(i + 1.25, y + (i % 2) * 0.5)
    path.lineTo(81.25, y + 8)
    path.lineTo(1.25, y + 8)
    path.closePath()
  }
  expect(path.getBounds()).toEqual([1.25, 2, 81.25, 26])
  expect(path.isPointInPath(31, 5)).toBe(true)
  expect(path.isPointInPath(31, 13)).toBe(false)
  ctx.fill(path)
  const png = canvas.encodeSync('png')
  const pending = canvas.encode('png')
  const copy = new Path2D(path)
  path.rect(85, 1, 4, 4)
  expect(copy.equals(path)).toBe(false)
  expect(canvas.encodeSync('png')).toEqual(png)
  ctx.fill(path)
  expect(ctx.getImageData(86, 2, 1, 1).data[3]).toBe(255)
  expect(await pending).toEqual(png)
})

test('replayed solid paths follow geometry, fill rule, clipping and paint state', async () => {
  const path = new Path2D()
  for (let x = 0; x <= 80; x++) path.lineTo(x + 1.25, 2.25 + (x % 5))
  path.lineTo(81.25, 24)
  path.lineTo(1.25, 24)
  path.closePath()
  path.rect(10, 12, 10, 8)
  const copy = new Path2D(path)
  function draw(p: Path2D, i: number) {
    const canvas = createCanvas(i === 6 ? 50 : 92, 32)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = i % 2 ? '#a34b7caa' : 'yellow'
    ctx.fillRect(0, 0, 28, 18)
    ctx.fillStyle = i % 2 ? '#33886680' : '#8a75ff'
    if (i === 4) ctx.translate(2.5, 3)
    if (i === 5) {
      ctx.beginPath()
      ctx.rect(0.25, 12, 22, 8)
      ctx.clip()
    }
    if (i === 7) ctx.globalAlpha = 0.35
    if (i === 8) ctx.globalCompositeOperation = 'xor'
    if (i === 9) ctx.filter = 'blur(1px)'
    ctx.fill(p, i === 3 ? 'evenodd' : 'nonzero')
    return canvas
  }
  // Independently parsed geometry exercises the normal renderer.
  for (let i = 0; i < 12; i++) {
    const expected = draw(new Path2D(copy.toSVGString()), i).data()
    expect(draw(copy, i).data().equals(expected)).toBe(true)
  }
  const snapshot = draw(path, 0)
  const pending = snapshot.encode('png')
  path.rect(84, 16, 6, 6)
  expect(draw(path, 0).data().equals(snapshot.data())).toBe(false)
  expect(await pending).toEqual(draw(copy, 0).encodeSync('png'))
})

test('async path capture keeps strokes, point reads and appended paints independent', async () => {
  const path = new Path2D()
  for (let x = 0; x <= 48; x++) path.lineTo(x + 1, 1 + (x % 3))
  path.lineTo(49, 16)
  path.lineTo(1, 16)
  path.closePath()
  const canvas = createCanvas(52, 24)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fill(path)
  const first = await canvas.encode('png')
  expect(await canvas.encode('png')).toEqual(first)
  expect(canvas.encodeSync('png')).toEqual(first)
  expect([...ctx.getImageData(12, 5, 1, 1).data]).toEqual([255, 0, 0, 255])
  ctx.strokeStyle = 'blue'
  ctx.lineWidth = 2
  ctx.stroke(path)
  expect([...ctx.getImageData(12, 16, 1, 1).data]).toEqual([0, 0, 255, 255])
  ctx.fillRect(0, 20, 10, 2)
  expect([...ctx.getImageData(3, 20, 1, 1).data]).toEqual([255, 0, 0, 255])
})

test('multiple cached fills preserve order, intervening commands and async snapshots', async () => {
  function shape(x: number) {
    const p = new Path2D()
    p.moveTo(x, 1)
    p.lineTo(x + 9, 2.5)
    p.lineTo(x + 12, 10)
    p.lineTo(x + 8, 16)
    p.lineTo(x, 14)
    p.closePath()
    p.rect(x + 2, 5, 4, 6)
    return p
  }
  const paths = [shape(1), shape(8), shape(15)]
  function draw(items: Path2D[], pass: number) {
    const canvas = createCanvas(32, 20)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = pass % 2 ? '#8090a0ab' : '#f0d0b0'
    ctx.fillRect(0, 0, 32, 20)
    ctx.fillStyle = pass % 2 ? '#ec28247f' : 'navy'
    ctx.fill(items[0])
    ctx.save()
    if (pass === 5) ctx.translate(1.25, 0.5)
    ctx.fillStyle = '#2817cab4'
    ctx.fill(items[1], pass === 4 ? 'nonzero' : 'evenodd')
    if (pass === 6) ctx.stroke(items[1])
    ctx.restore()
    ctx.clearRect(4, 6, 18, 2)
    ctx.fill(items[2])
    return canvas
  }
  for (let i = 0; i < 9; i++) {
    const expected = draw([shape(1), shape(8), shape(15)], i).encodeSync('png')
    const frame = draw(paths, i)
    const pending = frame.encode('png')
    if (i === 8) paths[0].rect(26, 1, 4, 2)
    expect(await pending).toEqual(expected)
    expect(frame.encodeSync('png')).toEqual(expected)
  }
  expect(draw(paths, 0).data()).not.toEqual(draw([shape(1), shape(8), shape(15)], 0).data())
})

test('adjacent masks keep their colors through concurrent encodes and the per-frame limit', async () => {
  const canvas = createCanvas(164, 20)
  const ctx = canvas.getContext('2d')
  for (let x = 0; x < 132; x++) {
    const shape = new Path2D()
    shape.moveTo(x, 1)
    shape.lineTo(x + 25, 3)
    shape.lineTo(x + 31, 12)
    shape.lineTo(x + 9, 19)
    shape.lineTo(x + 3, 16)
    shape.closePath()
    ctx.fillStyle = ['#327eac80', '#bb8414', '#3471f305'][x % 3]
    ctx.fill(shape)
  }
  const cold = canvas.encodeSync('png')
  const pending = [canvas.encode('png'), canvas.encode('png')]
  expect(await Promise.all(pending)).toEqual([cold, cold])
  expect(canvas.encodeSync('png')).toEqual(cold)
  expect(await canvas.encode('png')).toEqual(cold)
})

test('adjacent polygon fills match current-path fills across paint and path changes', async () => {
  function draw(separate: boolean) {
    const canvas = createCanvas(86, 26)
    const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' })
    ctx.translate(0.25, 1.5)
    if (separate) ctx.moveTo(0, 20)
    for (let i = 0; i < 12; i++) {
      if (i === 4) ctx.globalAlpha = 0.6
      if (i === 8) ctx.globalCompositeOperation = 'xor'
      ctx.fillStyle = i % 2 ? '#ea253b8f' : '#146ac2'
      const x = i * 6
      const shape = separate ? new Path2D() : ctx
      if (!separate) ctx.beginPath()
      shape.moveTo(x, 7)
      shape.lineTo(x + 15, 7)
      shape.lineTo(x + 2, 17)
      shape.lineTo(x + 8, 0)
      shape.lineTo(x + 14, 17)
      if (i !== 5) shape.closePath()
      const rule = i % 2 ? 'evenodd' : 'nonzero'
      if (shape instanceof Path2D) ctx.fill(shape, rule)
      else ctx.fill(rule)
    }
    if (!separate) {
      ctx.beginPath()
      ctx.moveTo(0, 20)
    }
    ctx.lineTo(85, 21)
    ctx.stroke()
    return canvas
  }
  const expected = draw(false)
  const actual = draw(true)
  expect(await actual.encode('png')).toEqual(expected.encodeSync('png'))
  expect(actual.data()).toEqual(expected.data())
})

test('a dash spanning a corner keeps its exact single-precision vertex', () => {
  const p = new Path2D()
  p.moveTo(100, 0)
  p.lineTo(1.2, 0)
  p.lineTo(1.2, 10)
  p.dash(100, 5, 0)
  expect(p.toSVGString()).toContain('L1.2 0L')
})

test('packing consecutive fills preserves the current path across reads, strokes and clips', () => {
  function draw(close: boolean) {
    const canvas = createCanvas(96, 48)
    const ctx = canvas.getContext('2d')
    for (let i = 0; i < 10; i++) {
      ctx.beginPath()
      ctx.moveTo(8 * i, 4)
      ctx.lineTo(8 * i + 19, 21)
      ctx.lineTo(8 * i, 43)
      // Filling closes the contour implicitly. An open contour keeps
      // the reference drawing out of the closed polygon batch.
      if (close || i === 9) ctx.closePath()
      ctx.fillStyle = i % 2 ? '#f0781180' : '#4080ff'
      ctx.fill()
    }
    const before = canvas.data()
    ctx.stroke()
    ctx.clip()
    ctx.fillStyle = '#22aa55'
    ctx.fillRect(0, 0, 96, 48)
    return [before, canvas.data()]
  }
  expect(draw(true)).toEqual(draw(false))
})

test('a polygon snapshot keeps its last fill and leaves the source path available', () => {
  function draw(close: boolean) {
    const source = createCanvas(256, 256)
    const ctx = source.getContext('2d')
    for (let x = 0; x < 220; x += 22) {
      ctx.beginPath()
      ctx.moveTo(x, 12)
      ctx.lineTo(x + 32, 90)
      ctx.lineTo(x, 90)
      ctx.lineTo(x + 25, 12)
      if (close) ctx.closePath()
      ctx.fillStyle = x % 44 ? '#1fa5ac80' : '#f74655'
      ctx.fill(x % 44 ? 'evenodd' : 'nonzero')
    }
    const copy = createCanvas(256, 256)
    copy.getContext('2d').drawImage(source, 0, 0)
    if (!close) ctx.closePath()
    ctx.stroke()
    return [copy.data(), source.data()]
  }
  const expected = draw(false)
  const actual = draw(true)
  expect(actual[0].equals(expected[0])).toBe(true)
  expect(actual[1].equals(expected[1])).toBe(true)
})
