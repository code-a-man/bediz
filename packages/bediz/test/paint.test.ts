import { createCanvas, DOMMatrix, GlobalFonts } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('CSS Color 4 fills and gradient stops resolve to the same sRGB bytes', () => {
  const ctx = createCanvas(2, 1).getContext('2d')
  for (const [css, rgb] of [
    ['lab(50% 50 0)', [193, 78, 121]],
    ['lab(80 -24 -12)', [132, 212, 220]],
    ['lch(50% 50 .25turn)', [136, 118, 22]],
    ['oklab(75% 25% 37.5%)', [255, 138, 13]],
    ['color(display-p3 .5 .4 .3)', [132, 101, 73]],
    ['color(rec2020 .5 .2 .2)', [169, 48, 64]],
    ['color(srgb-linear .4 .1 .2)', [170, 89, 124]],
    ['color(a98-rgb .5 .3 .1)', [143, 75, 12]],
    ['color(prophoto-rgb .6 .3 .2)', [219, 63, 59]],
    ['color(xyz-d50 .3 .2 .1)', [198, 86, 96]],
    ['color(xyz .3 .2 .1)', [206, 84, 81]],
    // Near byte boundaries, profile and white-point rounding both matter.
    ['color(display-p3 .19 .70 .91)', [0, 182, 238]],
    ['color(rec2020 .36 .63 .14)', [0, 177, 0]],
    ['color(a98-rgb .69 .11 .42)', [206, 22, 109]],
    ['color(prophoto-rgb .2 .01 .01)', [94, 0, 0]],
    ['color(xyz-d50 .77 .24 0)', [255, 0, 2]],
    ['color(xyz-d65 .51 .66 .44)', [173, 226, 162]],
    ['color(srgb-linear .859 .866 .605)', [239, 239, 204]],
    ['lab(41.63 40.76 91.79)', [168, 65, 0]],
    ['lch(48.46 122.44 254.05)', [0, 140, 255]],
    ['oklab(.08 -.05 -.37)', [54, 0, 150]],
    ['oklch(.74 .15 303.97)', [191, 145, 247]],
  ] as const) {
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const gradient = ctx.createLinearGradient(0, 0, 2, 0)
    gradient.addColorStop(0, css)
    gradient.addColorStop(1, css)
    ctx.fillStyle = gradient
    ctx.fillRect(1, 0, 1, 1)
    expect([...ctx.getImageData(0, 0, 2, 1).data], css).toEqual([...rgb, 255, ...rgb, 255])
  }
  ctx.clearRect(0, 0, 2, 1)
  ctx.fillStyle = 'lab(50 none none / 50%)'
  ctx.fillStyle = 'lab(50 bad 0)'
  ctx.fillRect(0, 0, 1, 1)
  expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(128)
  expect(() => ctx.createLinearGradient(0, 0, 1, 1).addColorStop(0, 'color(unknown 1 0 0)')).toThrow()
})

test('transform changes leave the current path fixed, including across restore', () => {
  const c = createCanvas(20, 4).getContext('2d')
  c.rect(0, 0, 2, 2)
  c.save()
  c.translate(4, 0)
  c.scale(2, 2)
  c.rect(0, 0, 2, 2)
  c.restore()
  c.setTransform({ e: 12 })
  c.fill()
  c.fillRect(0, 0, 2, 2)
  const alpha = [...c.getImageData(0, 0, 20, 4).data].filter((_, i) => i % 4 === 3)
  expect(alpha.reduce((a, b) => a + b)).toBe(24 * 255)
  expect(alpha.slice(0, 8)).toEqual([255, 255, 0, 0, 255, 255, 255, 255])
  expect(alpha[12]).toBe(255)
})

test('matrix order, aliases, snapshots and reset', () => {
  const c = createCanvas(16, 16).getContext('2d')
  c.setTransform({ m41: 3, m42: 2 })
  c.transform(2, 0, 0, 3, 0, 0)
  c.rotate(Math.PI / 2)
  c.translate(2, 1)
  const m = c.getTransform()
  expect(m).toBeInstanceOf(DOMMatrix)
  expect(m.e).toBeCloseTo(1)
  expect(m.f).toBeCloseTo(8)
  m.e = 30
  expect(c.getTransform().e).toBeCloseTo(1)
  expect(() => c.setTransform({ a: 1, m11: 2 })).toThrow(TypeError)
  c.resetTransform()
  expect(c.getTransform().isIdentity).toBe(true)
  c.scale(0, 1)
  c.fillRect(0, 0, 16, 16)
  c.setTransform()
  expect(c.getImageData(0, 0, 16, 16).data.some(Boolean)).toBe(false)
})

test('live gradients snapshot stops per draw and retain identity on restore', async () => {
  const canvas = createCanvas(8, 2)
  const c = canvas.getContext('2d')
  const g = c.createLinearGradient(0, 0, 8, 0)
  c.fillStyle = g
  c.save()
  g.addColorStop(0, 'red')
  c.fillRect(0, 0, 8, 1)
  c.fillStyle = 'white'
  c.restore()
  expect(c.fillStyle).toBe(g)
  g.addColorStop(1, 'blue')
  c.fillRect(0, 1, 8, 1)
  const bytes = canvas.encodeSync('png')
  g.addColorStop(0.5, 'green')
  expect(await canvas.encode('png')).toEqual(bytes)
  expect([...c.getImageData(7, 0, 1, 2).data]).toEqual([255, 0, 0, 255, 16, 0, 239, 255])
  expect(() => g.addColorStop(-0.1, 'red')).toThrow(expect.objectContaining({ name: 'IndexSizeError' }))
  expect(() => g.addColorStop(NaN, 'red')).toThrow(TypeError)
  expect(() => g.addColorStop(1, 'bad')).toThrow(expect.objectContaining({ name: 'SyntaxError' }))
  expect(() => c.createRadialGradient(0, 0, -1, 0, 0, 1)).toThrow(
    expect.objectContaining({ name: 'IndexSizeError' }),
  )
})

test('radial and conic colors use the transform of the draw', () => {
  const c = createCanvas(9, 5).getContext('2d')
  const g = c.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 2)
  g.addColorStop(1, 'white')
  g.addColorStop(0, 'black')
  c.translate(2, 2)
  c.fillStyle = g
  c.fillRect(-2, -2, 9, 5)
  expect([...c.getImageData(2, 2, 3, 1).data]).toEqual([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255])
  const sweep = c.createConicGradient(0, 0.5, 0.5)
  sweep.addColorStop(0, 'black')
  sweep.addColorStop(1, 'white')
  c.fillStyle = sweep
  c.beginPath()
  c.rect(-2, -2, 9, 5)
  c.fill()
  expect(c.getImageData(2, 3, 1, 1).data[0]).toBe(64)
})

test('stroke geometry, dash validation, state and hit queries', () => {
  const c = createCanvas(24, 12).getContext('2d')
  c.lineWidth = 2
  c.strokeStyle = '#00ff00'
  c.setLineDash([3])
  const list = c.getLineDash()
  list[0] = 0
  c.setLineDash([4, -2])
  expect(c.getLineDash()).toEqual([3, 3])
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'bevel'
  c.lineDashOffset = 1
  c.miterLimit = 2
  c.setLineDash([])
  c.restore()
  expect([c.lineCap, c.lineJoin, c.lineDashOffset, c.miterLimit]).toEqual(['butt', 'miter', 0, 10])
  c.moveTo(0, 2)
  c.lineTo(24, 2)
  c.stroke()
  expect(c.isPointInStroke(1, 2)).toBe(true)
  expect(c.isPointInStroke(4, 2)).toBe(false)
  expect([...c.getImageData(2, 1, 2, 1).data]).toEqual([0, 255, 0, 255, 0, 0, 0, 0])
  c.beginPath()
  c.roundRect(4, 4, 12, 8, [2, { x: 3, y: 2 }])
  expect(c.isPointInPath(6, 7)).toBe(true)
  expect(c.isPointInPath(4, 4)).toBe(false)
  c.setLineDash([])
  c.strokeRect(17, 5, 6, 6)
  expect(c.getImageData(18, 5, 1, 1).data[1]).toBe(255)
  expect(() => c.roundRect(1, 1, 3, 3, [])).toThrow(RangeError)
  expect(() => c.roundRect(1, 1, 3, 3, -1)).toThrow(RangeError)
})

test('gradient strokes, text and paths share a paint without changing the current path', () => {
  GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Card')
  const c = createCanvas(128, 64).getContext('2d')
  const g = c.createLinearGradient(0, 0, 128, 0)
  g.addColorStop(0, 'red')
  g.addColorStop(1, 'blue')
  c.font = '22px Card'
  c.strokeStyle = g
  c.fillStyle = g
  c.lineWidth = 2
  c.moveTo(0, 2)
  c.lineTo(128, 2)
  c.fillText('İz', 4, 26)
  c.strokeText('İz', 4, 54)
  c.setLineDash([4, 4])
  c.stroke()
  expect(c.getImageData(0, 4, 40, 22).data.some(Boolean)).toBe(true)
  expect(c.getImageData(0, 30, 40, 24).data.some(Boolean)).toBe(true)
  expect(c.getImageData(0, 2, 1, 1).data[0]).toBeGreaterThan(240)
  expect(c.getImageData(5, 2, 1, 1).data[3]).toBe(0)
})

test('Path2D copies keep their own coordinates and never replace the current path', async () => {
  const { Path2D } = await import('@code-a-man/bediz')
  const p = new Path2D()
  p.rect(0, 0, 4, 4)
  const clone = new Path2D(p)
  p.rect(1, 1, 2, 2)
  const c = createCanvas(12, 6).getContext('2d')
  c.rect(8, 0, 2, 2)
  c.translate(1, 0)
  c.fill(p, 'evenodd')
  p.rect(6, 0, 4, 4)
  expect(c.isPointInPath(clone, 2, 2)).toBe(true)
  expect(c.isPointInPath(p, 2, 2, 'evenodd')).toBe(true)
  expect(c.isPointInPath(p, 3, 2, 'evenodd')).toBe(false)
  expect(c.isPointInPath(9, 1)).toBe(true)
  expect(c.isPointInStroke(clone, 1, 2)).toBe(true)
  expect(c.getImageData(8, 0, 1, 1).data[3]).toBe(0)
  c.fill()
  expect(c.getImageData(8, 0, 1, 1).data[3]).toBe(255)
  c.clip(clone)
  c.fillStyle = 'lime'
  c.fillRect(-1, 0, 12, 6)
  expect(c.getImageData(1, 2, 1, 1).data[1]).toBe(255)
  expect(c.getImageData(8, 0, 1, 1).data[1]).toBe(0)
})

test('singular transforms discard rect and clip but map new line points', () => {
  const c = createCanvas(10, 10).getContext('2d')
  c.moveTo(0, 0)
  c.lineTo(8, 0)
  c.setTransform(0, 0, 0, 0, 0, 8)
  c.rect(0, 0, 10, 10)
  c.lineTo(2, 0)
  c.clip()
  c.resetTransform()
  c.fill()
  expect(c.getImageData(1, 4, 1, 1).data[3]).toBe(255)
  expect(c.getImageData(8, 8, 1, 1).data[3]).toBe(0)
})

test('implicit starting point of a curve survives a singular transform', () => {
  const c = createCanvas(100, 60).getContext('2d')
  c.setTransform(0, 0, 0, 0, 40, 30)
  c.quadraticCurveTo(10, 10, 90, 50)
  c.resetTransform()
  c.lineTo(90, 5)
  c.fill()
  expect(c.getImageData(40, 15, 1, 1).data[3]).toBe(255)
})

test('CSS keywords, percentages, modern alpha and HSL share the style parser', () => {
  const c = createCanvas(4, 1).getContext('2d')
  for (const [i, s] of [
    'rebeccapurple',
    'rgb(100% 0% 0% / 50%)',
    'hsl(120deg 100% 50%)',
    'currentColor',
  ].entries()) {
    c.fillStyle = s
    c.fillRect(i, 0, 1, 1)
  }
  expect([...c.getImageData(0, 0, 4, 1).data]).toEqual([
    102, 51, 153, 255, 255, 0, 0, 128, 0, 255, 0, 255, 0, 0, 0, 255,
  ])
})

test('fill snapshots gradient stops before a delayed read', () => {
  const c = createCanvas(4, 1).getContext('2d')
  const g = c.createLinearGradient(0, 0, 4, 0)
  g.addColorStop(0, 'red')
  c.fillStyle = g
  c.rect(0, 0, 4, 1)
  c.fill()
  g.addColorStop(1, 'blue')
  expect([...c.getImageData(3, 0, 1, 1).data]).toEqual([255, 0, 0, 255])
})

test('stroke skips a one-point path but keeps hit testing and dots in longer paths', async () => {
  const { Path2D } = await import('@code-a-man/bediz')
  const c = createCanvas(100, 100).getContext('2d')
  c.lineCap = 'round'
  c.lineWidth = 20
  c.moveTo(50, 50)
  c.lineTo(50, 50)
  c.stroke()
  expect(c.isPointInStroke(50, 45)).toBe(true)
  expect(c.getImageData(0, 0, 100, 100).data.some(Boolean)).toBe(false)
  const p = new Path2D()
  p.moveTo(50, 50)
  p.bezierCurveTo(50, 50, 50, 50, 50, 50)
  p.moveTo(80, 20)
  c.lineCap = 'square'
  c.setLineDash([5, 2])
  c.stroke(p)
  expect(c.getImageData(0, 0, 100, 100).data.some(Boolean)).toBe(false)
  p.lineTo(80, 20)
  c.setLineDash([])
  c.stroke(p)
  expect(c.getImageData(50, 50, 1, 1).data[3]).toBe(255)
  expect(c.getImageData(80, 20, 1, 1).data[3]).toBe(255)
})

// @napi-rs/canvas 1.2.1. A translucent paint keeps its fractional
// premultiplied channels until the blend has finished.
test('solid blend modes preserve paint precision across blocks and clipped tails', () => {
  const modes = [
    'soft-light',
    'color-dodge',
    'color-burn',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ] as const
  const full = [0x56585bff, 0xcc9b8dff, 0x1a161eff, 0x5e4c3cff, 0x155da5ff, 0x72471eff, 0x688aacff]
  const half = [0x9170527f, 0x9d7c5c7f, 0x8964427f, 0x9b6c427f, 0x89705c7f, 0x9b6c427f, 0x977c647f]
  for (const [i, mode] of modes.entries()) {
    const ctx = createCanvas(9, 2).getContext('2d')
    ctx.fillStyle = '#345678'
    ctx.fillRect(0, 0, 9, 1)
    ctx.fillStyle = '#15519233'
    ctx.fillRect(0, 1, 9, 1)
    ctx.fillStyle = '#da8431bf'
    ctx.globalCompositeOperation = mode
    ctx.fillRect(1, 0, 7, 1)
    ctx.rect(1, 1, 7, 1)
    ctx.clip()
    ctx.globalAlpha = 0.5
    ctx.fillRect(0, 1, 9, 1)
    const bytes = Buffer.from(ctx.getImageData(0, 0, 9, 2).data)
    for (let x = 1; x <= 7; x++) {
      expect(bytes.readUInt32BE(4 * x), mode).toBe(full[i])
      expect(bytes.readUInt32BE(4 * (x + 9)), mode).toBe(half[i])
    }
    expect(bytes.readUInt32BE(0)).toBe(0x345678ff)
    expect(bytes.readUInt32BE(4 * 17) & 255).toBe(51)
  }
})

test('solid paint alpha keeps half-byte rounding through the final blend', () => {
  for (const [mode, alpha] of [
    ['soft-light', 170],
    ['hue', 171],
  ] as const) {
    const ctx = createCanvas(2, 1).getContext('2d')
    ctx.fillStyle = '#000000aa'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = '#0000005f'
    ctx.fillRect(1, 0, 1, 1)
    ctx.globalCompositeOperation = mode
    ctx.globalAlpha = 0.5
    ctx.fillStyle = '#33339903'
    ctx.fillRect(0, 0, 1, 1)
    ctx.globalAlpha = 0.140625
    ctx.fillStyle = '#24ce0711'
    ctx.fillRect(1, 0, 1, 1)
    const data = ctx.getImageData(0, 0, 2, 1).data
    expect([data[3], data[7]]).toEqual([alpha, 96])
  }
})
