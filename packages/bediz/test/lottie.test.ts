import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvas, GifEncoder, GlobalFonts, LottieAnimation, type SKRSContext2D } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const base = { v: '5.8.0', w: 40, h: 24, ip: 5, op: 25, fr: 10 }
const solid = { ty: 1, ip: 5, op: 25, sc: '#ff0000', sw: 6, sh: 6 }
const k = (k: unknown) => ({ a: 0, k })
const move = {
  a: 1,
  k: [
    { t: 5, s: [0, 0], e: [20, 0] },
    { t: 25, s: [20, 0] },
  ],
}
const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const clear = [0, 0, 0, 0]
const fill = { ty: 'fl', c: k([1, 0, 0, 1]) }
const rect = { ty: 'rc', p: k([5, 5]), s: k([8, 8]), r: k(2) }

function load(layers: object[], extra = {}) {
  return LottieAnimation.loadFromData(JSON.stringify({ ...base, layers, ...extra }))
}

function draw(animation: LottieAnimation) {
  const ctx = createCanvas(base.w, base.h).getContext('2d')
  animation.render(ctx)
  return ctx
}

function pixel(ctx: SKRSContext2D, x: number, y: number) {
  return Array.from(ctx.getImageData(x, y, 1, 1).data)
}

function box(x: number) {
  const tangents = Array.from({ length: 4 }, () => [0, 0])
  return {
    c: true,
    v: [
      [x, 0],
      [x + 6, 0],
      [x + 6, 6],
      [x, 6],
    ],
    i: tangents,
    o: tangents,
  }
}

test('metadata, seek units and the exclusive out-point work with a nonzero start', () => {
  const a = load([{ ...solid, ks: { p: move } }])
  expect([a.version, a.width, a.height, a.inPoint, a.outPoint, a.frames, a.fps, a.duration]).toEqual([
    '5.8.0',
    40,
    24,
    5,
    25,
    20,
    10,
    2,
  ])
  expect(pixel(draw(a), 0, 0)).toEqual(red)
  a.seek(0.5)
  expect(pixel(draw(a), 10, 0)).toEqual(red)
  a.seekFrame(3.5)
  const partial = pixel(draw(a), 3, 1)[3]
  expect(partial).toBeGreaterThan(0)
  expect(partial).toBeLessThan(255)
  a.seekTime(0.2)
  expect(pixel(draw(a), 2, 0)).toEqual(red)
  a.seek(4)
  expect(pixel(draw(a), 25, 0)).toEqual(red)
  a.seek(-2)
  expect(pixel(draw(a), 0, 0)).toEqual(red)
})

test('render fits and clips the composition, ignoring and preserving caller state and path', () => {
  const ctx = createCanvas(64, 64).getContext('2d')
  ctx.fillStyle = 'blue'
  ctx.fillRect(0, 0, 64, 64)
  ctx.rect(1, 1, 3, 3)
  ctx.clip()
  ctx.translate(12, 10)
  ctx.globalAlpha = 0.25
  ctx.globalCompositeOperation = 'destination-out'
  const a = load([{ ...solid, sw: 100 }])
  a.render(ctx, { x: 2, y: 8, width: 60, height: 24 })
  expect(pixel(ctx, 11, 9)).toEqual(blue)
  expect(pixel(ctx, 12, 9)).toEqual(red)
  expect(pixel(ctx, 52, 9)).toEqual(blue)
  expect(ctx.getTransform().e).toBe(12)
  expect(ctx.globalAlpha).toBe(0.25)
  expect(ctx.globalCompositeOperation).toBe('destination-out')
  ctx.globalAlpha = 1
  ctx.resetTransform()
  ctx.fill()
  expect(pixel(ctx, 2, 2)).toEqual(clear)
  ctx.fillRect(0, 0, 64, 64)
  expect(pixel(ctx, 12, 9)).toEqual(red)
})

test('separated position channels, temporal easing and hold frames are sampled independently', () => {
  const x = {
    a: 1,
    k: [
      { t: 5, s: [0], o: { x: [1 / 3], y: [0] }, i: { x: [2 / 3], y: [0] } },
      { t: 25, s: [32] },
    ],
  }
  const y = {
    a: 1,
    k: [
      { t: 5, s: [1], h: 1 },
      { t: 20, s: [12] },
    ],
  }
  const a = load([{ ...solid, ks: { p: { s: true, x, y } } }])
  a.seek(0.5)
  const ctx = draw(a)
  expect(pixel(ctx, 5, 2)).toEqual(red)
  expect(pixel(ctx, 16, 2)).toEqual(clear)
  a.seekFrame(15)
  expect(pixel(draw(a), 15, 13)).toEqual(red)
})

test('motion tangents follow distance along the curve, including backwards seeks', () => {
  const motion = (to: number[], ti: number[]) =>
    load([
      {
        ...solid,
        ks: {
          p: {
            a: 1,
            k: [
              { t: 5, s: [0, 0], to, ti },
              { t: 25, s: [32, 0] },
            ],
          },
        },
      },
    ])
  const straight = motion([0, 0], [0, 0])
  straight.seek(0.25)
  expect(pixel(draw(straight), 6, 0)).toEqual(clear)
  expect(pixel(draw(straight), 8, 0)).toEqual(red)
  const curve = motion([0, 20], [0, 20])
  curve.seek(0.75)
  curve.seek(0.25)
  const ctx = draw(curve)
  expect(pixel(ctx, 5, 12)).toEqual(red)
  expect(pixel(ctx, 5, 0)).toEqual(clear)
})

test('groups, gradient stops, strokes and repeated geometry render in stack order', () => {
  const gradient = { ty: 'gf', t: 1, s: k([1, 0]), e: k([9, 0]), g: { p: 2, k: k([0, 1, 0, 0, 1, 0, 0, 1]) } }
  const stroke = { ty: 'st', w: k(2), c: k([0, 1, 0]) }
  const group = { ty: 'gr', it: [rect, stroke, gradient, { ty: 'tr', p: k([1, 4]) }] }
  const ctx = draw(load([{ ty: 4, shapes: [group, { ty: 'rp', c: k(3), tr: { p: k([12, 0]) } }] }]))
  for (const x of [2, 14, 26]) {
    expect(pixel(ctx, x, 9)).toEqual([0, 255, 0, 255])
    expect(pixel(ctx, x + 1, 9)[0]).toBeGreaterThan(170)
    expect(pixel(ctx, x + 6, 9)[2]).toBeGreaterThan(170)
  }
})

test('opacity stops can fade a gradient between two color stops', () => {
  const stops = [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0.5, 0, 1, 1]
  const gradient = { ty: 'gf', t: 1, s: k([0, 0]), e: k([40, 0]), g: { p: 2, k: k(stops) } }
  const ctx = draw(load([{ ty: 4, shapes: [{ ...rect, p: k([20, 12]), s: k([40, 24]) }, gradient] }]))
  expect(pixel(ctx, 1, 5)[3]).toBeGreaterThan(210)
  expect(pixel(ctx, 20, 5)[3]).toBeLessThan(20)
  expect(pixel(ctx, 37, 5)[3]).toBeGreaterThan(210)
})

test('trim paths reveal a partial stroke without closing an open contour', () => {
  const line = {
    ...box(0),
    c: false,
    v: [
      [2, 10],
      [38, 10],
    ],
  }
  const stroke = { ty: 'st', w: k(4), c: k([1, 0, 0]), lc: 1 }
  const trim = { ty: 'tm', s: k(0), e: k(50), o: k(0) }
  const ctx = draw(load([{ ty: 4, shapes: [{ ty: 'sh', ks: k(line) }, stroke, trim] }]))
  expect(pixel(ctx, 5, 10)).toEqual(red)
  expect(pixel(ctx, 30, 10)).toEqual(clear)
})

test('animated path vertices and an ellipse clip correctly under layer masks', () => {
  const path = {
    ty: 'sh',
    ks: {
      a: 1,
      k: [
        { t: 5, s: [box(0)] },
        { t: 25, s: [box(20)] },
      ],
    },
  }
  const mask = { mode: 'a', pt: k(box(7)), o: k(100) }
  const a = load([{ ty: 4, ip: 5, op: 25, shapes: [path, fill], masksProperties: [mask] }])
  a.seek(0.5)
  const ctx = draw(a)
  expect(pixel(ctx, 9, 2)).toEqual(clear)
  expect(pixel(ctx, 11, 2)).toEqual(red)
  expect(pixel(ctx, 14, 2)).toEqual(clear)
  const el = { ty: 'el', p: k([6, 5]), s: k([10, 10]) }
  const inverted = draw(load([{ ty: 4, shapes: [el, fill], masksProperties: [{ ...mask, inv: true }] }]))
  expect(pixel(inverted, 5, 4)).toEqual(red)
  expect(pixel(inverted, 8, 4)).toEqual(clear)
})

test('parent transforms and stretched precompositions use the correct timelines', () => {
  const layers = [
    { ty: 3, ind: 1, ks: { p: k([3, 5]) } },
    { ty: 0, parent: 1, ip: 5, op: 25, refId: 'nested', w: 18, h: 12, st: 5, sr: 2 },
  ]
  const nested = { ...solid, ks: { p: move } }
  const a = load(layers, { assets: [{ id: 'nested', layers: [nested] }] })
  a.seekFrame(0)
  expect(pixel(draw(a), 4, 6)).toEqual(clear)
  a.seekFrame(16)
  const ctx = draw(a)
  expect(pixel(ctx, 5, 6)).toEqual(clear)
  expect(pixel(ctx, 6, 6)).toEqual(red)
})

test('alpha mattes and layer opacity composite once over the background', () => {
  const a = load([
    { ...solid, td: 1 },
    { ...solid, sw: 12, tt: 1, ks: { o: k(50) } },
    { ...solid, sc: '#0000ff', sw: 20 },
  ])
  const ctx = draw(a)
  expect(pixel(ctx, 2, 2)[0]).toBeCloseTo(128, -1)
  expect(pixel(ctx, 9, 2)).toEqual(blue)
})

test('images load from data URIs, file-relative directories and an explicit resource root', () => {
  const root = mkdtempSync(join(tmpdir(), 'bediz-animation-'))
  try {
    const dir = join(root, 'clip')
    mkdirSync(dir)
    const png = draw(load([solid])).canvas.toBuffer('image/png')
    writeFileSync(join(dir, 'tile.png'), png)
    writeFileSync(join(root, 'outside.png'), png)
    symlinkSync(join(root, 'outside.png'), join(dir, 'link.png'))
    const json = (p: string) =>
      Buffer.from(
        JSON.stringify({ ...base, assets: [{ id: 'tile', p }], layers: [{ ty: 2, refId: 'tile' }] }),
      )
    const file = join(dir, 'clip.json')
    writeFileSync(file, json('tile.png'))
    expect(pixel(draw(LottieAnimation.loadFromFile(file)), 1, 1)).toEqual(red)
    const read = (p: string) =>
      pixel(draw(LottieAnimation.loadFromData(json(p), { resourcePath: dir })), 1, 1)
    expect(read(`data:image/png;base64,${png.toString('base64')}`)).toEqual(red)
    expect(read('tile.png')).toEqual(red)
    expect(read('../outside.png')).toEqual(clear)
    expect(read('link.png')).toEqual(clear)
    expect(read('missing.png')).toEqual(clear)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a font embedded in a text layer stays local to its composition', () => {
  const bytes = readFileSync(new URL('../../../assets/SpaceGrotesk-Bold.ttf', import.meta.url))
  const font = {
    fName: 'Demo',
    fFamily: 'BedizAnimationTest',
    fPath: `data:font/ttf;base64,${bytes.toString('base64')}`,
  }
  const style = { t: 'Hi', s: 18, f: 'Demo', fc: [1, 0, 0] }
  const layer = { ty: 5, ks: { p: k([1, 20]) }, t: { d: { k: [{ t: 0, s: style }] } } }
  const ctx = draw(load([layer], { fonts: { list: [font] } }))
  expect(ctx.canvas.data().some((v, i) => i % 4 === 0 && v > 0)).toBe(true)
  expect(GlobalFonts.has('BedizAnimationTest')).toBe(false)
})

test('Lottie frames can be passed straight to the GIF encoder', () => {
  const a = load([{ ...solid, ks: { p: move } }])
  const gif = new GifEncoder(a.width, a.height)
  for (const t of [0, 0.5, 1]) {
    a.seek(t)
    const ctx = draw(a)
    const pixels = ctx.getImageData(0, 0, a.width, a.height).data
    gif.addFrame(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), a.width, a.height, {
      delay: 100,
    })
  }
  expect(gif.finish().subarray(0, 6).toString()).toBe('GIF89a')
})

test('malformed input, invalid arguments and cyclic compositions fail without painting', () => {
  for (const source of ['oops', '[]', '{}', JSON.stringify({ ...base, fr: 0 })])
    expect(() => LottieAnimation.loadFromData(source)).toThrow(/Failed to load/)
  expect(() => LottieAnimation.loadFromFile('missing-animation.json')).toThrow(/from file/)
  const layer = { ty: 0, refId: 'loop' }
  const a = load([layer], { assets: [{ id: 'loop', layers: [layer] }] })
  const ctx = createCanvas(5, 5).getContext('2d')
  expect(() => a.seekTime('1' as never)).toThrow(/f64/)
  expect(() => a.render({} as never)).toThrow(/CanvasRenderingContext2D/)
  expect(() => a.render(ctx, {} as never)).toThrow(/Missing field/)
  expect(() => a.render(ctx)).toThrow(/too complex/)
  expect(pixel(ctx, 2, 2)).toEqual(clear)
})

test('embedded SVG layers resolve palette variables in base64 and percent-encoded data URIs', () => {
  const svg =
    '<svg width="6" height="6" style="--bg:red; background:var(--bg)"><rect width="2" height="2" fill="blue"/></svg>'
  for (const p of [
    `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  ]) {
    const ctx = draw(load([{ ty: 2, refId: 'icon' }], { assets: [{ id: 'icon', p }] }))
    expect(pixel(ctx, 1, 1)).toEqual(blue)
    expect(pixel(ctx, 4, 4)).toEqual(red)
  }
})

test('radial gradient highlights move the focus along the animated angle', () => {
  const gradient = {
    ty: 'gf',
    t: 2,
    s: k([20, 12]),
    e: k([30, 12]),
    h: k(80),
    a: {
      a: 1,
      k: [
        { t: 5, s: [0] },
        { t: 15, s: [180] },
      ],
    },
    g: { p: 2, k: k([0, 1, 0, 0, 1, 0, 0, 1]) },
  }
  const a = load([{ ty: 4, ip: 5, op: 25, shapes: [{ ...rect, p: k([20, 12]), s: k([40, 24]) }, gradient] }])
  a.seekFrame(0)
  expect(pixel(draw(a), 28, 12)[0]).toBeGreaterThan(180)
  a.seekFrame(10)
  expect(pixel(draw(a), 12, 12)[0]).toBeGreaterThan(180)
})

test('a UTF-8 BOM does not hide the Lottie document', () => {
  const text = `\uFEFF${JSON.stringify({ ...base, layers: [solid] })}`
  for (const source of [text, Buffer.from(text)]) {
    expect(pixel(draw(LottieAnimation.loadFromData(source)), 1, 1)).toEqual(red)
  }
})
