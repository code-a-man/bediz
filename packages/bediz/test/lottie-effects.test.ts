import { createCanvas, LottieAnimation } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const k = (k: unknown) => ({ a: 0, k })
const ks = { p: k([0, 0, 0]), a: k([0, 0, 0]), s: k([100, 100, 100]), r: k(0), o: k(100) }
const solid = { ty: 1, ip: 0, op: 20, ind: 2, sc: '#ff0000', sw: 16, sh: 20, ks }
const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const empty = [0, 0, 0, 0]

function render(layers: object[], frame = 0, extra = {}) {
  const doc = { v: '5.8.0', w: 80, h: 60, ip: 0, op: 20, fr: 10, layers, ...extra }
  const clip = LottieAnimation.loadFromData(JSON.stringify(doc))
  const ctx = createCanvas(doc.w, doc.h).getContext('2d')
  clip.seekFrame(frame)
  clip.render(ctx)
  return (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
}

function effect(ty: number, values: unknown[]) {
  return { ty, en: 1, ef: values.map((value, index) => ({ ix: index + 1, v: k(value) })) }
}

test('luma and inverted luma mattes account for coverage, color and opacity', () => {
  for (const [sc, alpha] of [
    ['#ffffff', 255],
    ['#ff0000', 54],
    ['#0000ff', 18],
    ['#000000', 0],
  ] as const) {
    for (const tt of [3, 4]) {
      const matte = { ...solid, ind: 1, td: 1, sc }
      const pixel = render([matte, { ...solid, tt, sw: 32 }])
      expect(pixel(4, 4)[3]).toBe(tt === 3 ? alpha : 255 - alpha)
      expect(pixel(22, 4)).toEqual(tt === 3 ? empty : red)
    }
  }
  const matte = { ...solid, ind: 1, td: 1, ks: { ...ks, o: k(50) } }
  const pixel = render([matte, { ...solid, ty: 3 }, { ...solid, tt: 3, tp: 1 }])
  expect(pixel(6, 6)).toEqual([255, 0, 0, 27])
})

test('fill, tint and tritone remap isolated layers in order without affecting the backdrop', () => {
  const fill = effect(21, [0, 0, [0, 0, 1, 1], 0, 0, 0, 1])
  const tint = effect(20, [[0, 0, 0, 1], [1, 1, 1, 1], 100])
  const tritone = effect(23, [[1, 1, 1, 1], [0, 1, 0, 1], [0, 0, 0, 1], 0])
  const background = { ...solid, sw: 80, sc: '#ffff00' }
  const pixel = render([{ ...solid, ef: [fill, tint] }, background])
  expect(pixel(6, 6)).toEqual([18, 18, 18, 255])
  expect(pixel(40, 6)).toEqual([255, 255, 0, 255])
  expect(render([{ ...solid, ef: [tritone] }])(6, 6)).toEqual([0, 108, 0, 255])
  expect(render([{ ...solid, ef: [{ ...fill, en: 0 }] }])(6, 6)).toEqual(red)
  fill.ef[2].v = k([
    { t: 0, s: [1, 0, 0] },
    { t: 20, s: [0, 0, 1] },
  ])
  expect(render([{ ...solid, ef: [fill] }], 10)(6, 6)).toEqual([128, 0, 128, 255])
})

test('Gaussian blur and drop shadow use the layer alpha, including a shadow-only pass', () => {
  const blur = effect(29, [4, 1, 0])
  const fuzzy = render([{ ...solid, ef: [blur] }])
  expect(fuzzy(15, 10)).toEqual([255, 0, 0, 170])
  expect(fuzzy(16, 10)).toEqual([255, 0, 0, 85])
  const horizontal = render([{ ...solid, ef: [effect(29, [10, 2, 0])] }])
  expect(horizontal(18, 10)).toEqual([255, 0, 0, 57])
  expect(horizontal(10, 21)).toEqual(empty)
  const vertical = render([{ ...solid, ef: [effect(29, [10, 3, 0])] }])
  expect(vertical(18, 10)).toEqual(empty)
  expect(vertical(10, 22)).toEqual([255, 0, 0, 57])
  const repeat = render([{ ...solid, ef: [effect(29, [4, 1, 1])] }])
  expect(repeat(0, 0)).toEqual(red)
  expect(repeat(16, 1)).toEqual(empty)
  const shadow = effect(25, [[0, 0, 1, 1], 128, 90, 5, 0, 0])
  const pixel = render([{ ...solid, ef: [shadow] }])
  expect(pixel(1, 1)).toEqual(red)
  expect(pixel(18, 10)).toEqual([0, 0, 255, 128])
  shadow.ef[5].v = k(1)
  const only = render([{ ...solid, ef: [shadow] }])
  expect(only(1, 1)).toEqual(empty)
  expect(only(18, 10)).toEqual([0, 0, 255, 128])
})

const camera = {
  ty: 13,
  ind: 1,
  ip: 0,
  op: 20,
  ddd: 1,
  pe: k(100),
  ks: { ...ks, p: k([40, 30, -100]), a: k([40, 30, 0]) },
}
const box = { ...solid, ddd: 1, sw: 20, ks: { ...ks, p: k([40, 30, 0]), a: k([10, 10, 0]) } }

test('the camera projects 3D layers by depth and keeps 2D overlays in composition space', () => {
  const p = k([
    { t: 0, s: [40, 30, -50], to: [0, 0, 0], ti: [0, 0, 0] },
    { t: 20, s: [40, 30, 150] },
  ])
  const layers = [camera, { ...box, ks: { ...box.ks, p } }, { ...solid, sc: '#0000ff' }]
  const near = render(layers)
  expect(near(19, 30)).toEqual(empty)
  expect(near(20, 30)).toEqual(red)
  const far = render(layers, 10)
  expect(far(30, 30)).toEqual(empty)
  expect(far(40, 30)).toEqual(red)
  expect(far(10, 10)).toEqual(blue)
  const behind = render([camera, { ...box, ks: { ...box.ks, p: k([40, 30, -200]) } }])
  expect(behind(40, 30)).toEqual(empty)
  const parent = { ...solid, ty: 3, ind: 3, ddd: 1, ks: { ...ks, p: k([8, 4, 0]) } }
  const shifted = render([parent, { ...camera, parent: 3 }, box])
  expect(shifted(22, 16)).toEqual(red)
  expect(shifted(42, 30)).toEqual(empty)
})

test('tilt projects both solids and vector layers onto a perspective plane', () => {
  const rectangle = { ty: 'rc', p: k([10, 10]), s: k([20, 20]) }
  const fill = { ty: 'fl', c: k([1, 0, 0, 1]) }
  for (const layer of [box, { ...box, ty: 4, shapes: [rectangle, fill] }]) {
    const pixel = render([camera, { ...layer, ks: { ...box.ks, ry: k(45) } }])
    expect(pixel(40, 30)).toEqual(red)
    expect(pixel(30, 30)).toEqual(empty)
    expect(pixel(44, 30)).toEqual(red)
    expect(pixel(49, 30)).toEqual(empty)
  }
})

// The same path glyph keeps selector tests independent of the host's fonts.
const glyph = {
  ch: 'A',
  fFamily: 'Demo',
  style: 'Regular',
  size: 14,
  w: 70,
  data: {
    shapes: [
      {
        ty: 'gr',
        it: [
          {
            ty: 'sh',
            ks: k({
              c: true,
              v: [
                [0, 0],
                [60, 0],
                [60, -60],
                [0, -60],
              ],
              i: Array(4).fill([0, 0]),
              o: Array(4).fill([0, 0]),
            }),
          },
          { ty: 'tr', ...ks },
        ],
      },
    ],
  },
}
function text(a: object, frame = 0, s = {}) {
  const font = { fName: 'Example', fFamily: 'Demo', fStyle: 'Regular', ascent: 73 }
  const style = { lh: 18, ls: 0, t: 'AAA', s: 14, f: 'Example', fc: [1, 0, 0], j: 0, tr: 0 }
  const selector = { t: 0, r: 2, b: 1, s: k(1), e: k(2), a: k(100), o: k(0), sh: 1, ...s }
  const layer = {
    ty: 5,
    ind: 1,
    ks: { ...ks, p: k([10, 25, 0]) },
    ip: 0,
    op: 20,
    t: { d: { k: [{ t: 0, s: style }] }, a: [{ a, s: selector }] },
  }
  return render([layer], frame, { fonts: { list: [font] }, chars: [glyph] })
}

test('a text animator targets one glyph, interpolating its position and color', () => {
  const style = {
    p: k([
      { t: 0, s: [0, 0, 0] },
      { t: 16, s: [0, 16, 0] },
    ]),
    fc: k([0, 0, 1]),
  }
  const pixel = text(style, 16)
  expect(pixel(12, 20)).toEqual(red)
  expect(pixel(23, 20)).toEqual(empty)
  expect(pixel(23, 36)).toEqual(blue)
  expect(pixel(32, 20)).toEqual(red)
  expect(text(style, 8)(23, 28)).toEqual(blue)
  expect(text({ o: k(0) })(23, 20)).toEqual(empty)
})

test('tracking is split across adjacent gaps and rotation uses the glyph baseline', () => {
  const tracked = text({ t: k(8) })
  expect(tracked(21, 20)).toEqual(empty)
  expect(tracked(42, 20)).toEqual(red)
  expect(text({ r: k(90) })(27, 27)).toEqual(red)
  expect(text({ s: k([50, 50, 100]) })(23, 17)).toEqual(empty)
})

test('keyframed percentage selectors can advance across a text run', () => {
  const range = {
    r: 1,
    s: k(0),
    e: k([
      { t: 0, s: [0] },
      { t: 18, s: [100] },
    ]),
  }
  const pixel = text({ fc: k([0, 0, 1]) }, 6, range)
  expect(pixel(12, 20)).toEqual(blue)
  expect(pixel(23, 20)).toEqual(red)
  expect(pixel(32, 20)).toEqual(red)
})
