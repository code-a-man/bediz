import { readFileSync } from 'node:fs'
import { convertSVGTextToPath, createCanvas, GlobalFonts, Image } from '@code-a-man/bediz'
import { afterEach, beforeEach, expect, test } from 'vitest'

const face = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
beforeEach(() => {
  expect(GlobalFonts.register(face, 'Kart')).toBeTruthy()
})
afterEach(() => {
  GlobalFonts.removeAll()
})

function doc(body: string) {
  return `<svg width="200" height="60" xmlns="http://www.w3.org/2000/svg"><g font-family="Kart" font-size="32">${body}</g></svg>`
}

function pixels(svg: Buffer) {
  const image = new Image()
  image.src = svg
  const ctx = createCanvas(200, 60).getContext('2d')
  ctx.drawImage(image, 0, 0)
  return Buffer.from(ctx.getImageData(0, 0, 200, 60).data)
}

test('SVG text uses the registered outline, kerning and XML character data', () => {
  const text = doc('<text x="5" y="40" fill="red">AV &amp; İ</text>')
  const svg = convertSVGTextToPath(text)
  expect(Buffer.isBuffer(svg)).toBe(true)
  expect(svg.toString()).not.toContain('<text')
  expect(svg.toString().match(/<path /g)).toHaveLength(4)
  expect(svg.toString()).toContain('Q')
  expect(convertSVGTextToPath(Buffer.from(text.replace('&amp;', '&#38;')))).toEqual(svg)
  const ctx = createCanvas(200, 60).getContext('2d')
  ctx.font = '32px Kart'
  const xs = [...svg.toString().matchAll(/translate\(([^ ]+) /g)].map((m) => Number(m[1]))
  expect(xs[1]).toBeCloseTo(5 + ctx.measureText('AV').width - ctx.measureText('V').width)
  const data = pixels(Buffer.from(text))
  expect(data.equals(pixels(svg))).toBe(true)
  expect(data.some((n, i) => i % 4 === 0 && n === 255)).toBe(true)
  expect(data.some((n, i) => i % 4 === 1 && n !== 0)).toBe(false)
})

test('SVG image freezes text before fonts are removed, retaining non-text shapes', () => {
  const src = Buffer.from(doc('<rect width="3" height="3" fill="blue"/><text x="8" y="40">Türkçe</text>'))
  const svg = convertSVGTextToPath(src)
  const image = new Image()
  image.src = src
  GlobalFonts.removeAll()
  const ctx = createCanvas(200, 60).getContext('2d')
  ctx.drawImage(image, 0, 0)
  const data = Buffer.from(ctx.getImageData(0, 0, 200, 60).data)
  expect([...data.subarray(0, 4)]).toEqual([0, 0, 255, 255])
  expect(data.subarray(10 * 200 * 4).some((n) => n !== 0)).toBe(true)
  expect(data.equals(pixels(svg))).toBe(true)
})

test('text-anchor, absolute units, tspan visibility and positioning', () => {
  const paths = (s: string) =>
    [
      ...convertSVGTextToPath(doc(s))
        .toString()
        .matchAll(/translate\(([^ ]+) ([^)]+)\)/g),
    ].map((m) => [Number(m[1]), Number(m[2])])
  const centered = paths('<text x="50%" y=".5in" text-anchor="middle">A</text>')
  const ctx = createCanvas(200, 60).getContext('2d')
  ctx.font = '32px Kart'
  expect(centered[0][0]).toBeCloseTo(100 - ctx.measureText('A').width / 2)
  expect(centered[0][1]).toBe(48)
  const hidden = paths('<text x="4" y="40">A<tspan visibility="hidden">M</tspan>B</text>')
  const positioned = paths(`<text x="4 ${hidden[1][0]}" y="40">AB</text>`)
  expect(positioned).toEqual(hidden)
  expect(hidden[1][0]).toBeGreaterThan(paths('<text x="4" y="40">AB</text>')[1][0])
})

test('invalid documents fail, comments and active content do not turn into paths', () => {
  for (const input of ['', '<svg><text></svg>', '<html/>']) {
    expect(() => convertSVGTextToPath(input)).toThrow('Convert svg text to path failed')
  }
  const result = convertSVGTextToPath(
    doc('<!-- <text>A</text> --><script>alert(1)</script><text onclick="alert(2)">B</text>'),
  ).toString()
  expect(result.match(/<path /g)).toHaveLength(1)
  expect(result).not.toContain('alert')
})

test('SVG references resolve the same text in local aliases and skip recursive uses', () => {
  const shared = doc(
    '<defs><g id="word"><text y="40">İpek</text><use href="#word"/></g></defs><use xmlns:l="http://www.w3.org/1999/xlink" l:href="#word" x="12" fill="red"/>',
  )
  const direct = doc('<g transform="translate(12 0)" fill="red"><text y="40">İpek</text></g>')
  const svg = convertSVGTextToPath(shared)
  expect(svg.toString().match(/<path /g)).toHaveLength(4)
  expect(pixels(svg).equals(pixels(Buffer.from(direct)))).toBe(true)
})

test('large SVG use trees keep independent drawings and small references', () => {
  function copies(name: string, leaf: string, depth: number) {
    let defs = `<g id="${name}0">${leaf}</g>`
    for (let i = 1; i <= depth; i++) {
      const use = `<use href="#${name}${i - 1}"/>`
      defs += `<g id="${name}${i}">${use}${use}</g>`
    }
    return `<defs>${defs}</defs><use xmlns:xlink="http://www.w3.org/1999/xlink" href="#${name}${depth}"/>`
  }
  const icon = '<rect width="6" height="4" rx="1"/>'
  const small = `<circle r="8"/>${copies('dot', icon, 2)}`
  const huge = copies('empty', '', 18)
  const expected = convertSVGTextToPath(doc(small))
  expect(expected.toString().match(/<rect/g)).toHaveLength(4)
  expect(convertSVGTextToPath(doc(copies('bars', icon, 11) + small + huge))).toEqual(expected)
  expect(
    convertSVGTextToPath(doc(huge + small + copies('words', `<text>${'İ'.repeat(40)}</text>`, 8))),
  ).toEqual(expected)
})

test('inherited gradient paint survives a long reference chain and a root transform', () => {
  let gradients =
    '<linearGradient id="g0"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>'
  for (let i = 1; i <= 130; i++) gradients += `<linearGradient id="g${i}" href="#g${i - 1}"/>`
  const svg = (id: number) =>
    convertSVGTextToPath(
      doc(`<defs>${gradients}</defs><rect width="40" height="60" fill="url(#g${id})"/>`).replace(
        '<svg ',
        '<svg transform="translate(10 0)" ',
      ),
    )
  const data = pixels(svg(130))
  expect(data.equals(pixels(svg(0)))).toBe(true)
  expect(data[3]).toBe(0)
  expect(data[12 * 4]).toBeGreaterThan(180)
  expect(data[48 * 4 + 2]).toBeGreaterThan(180)
})

test('a text clip exposes the ink including its counters and excludes hidden spans', () => {
  const svg = Buffer.from(
    '<svg width="200" height="60"><clipPath id="c"><text font-family="Kart" font-size="32" x="8" y="40">O<tspan visibility="hidden">MMM</tspan>A</text></clipPath><rect width="200" height="60" fill="red" clip-path="url(#c)"/></svg>',
  )
  const ink = pixels(svg)
  const path = pixels(convertSVGTextToPath(svg))
  expect(path.equals(ink)).toBe(true)
  const hits = (start: number, end: number) =>
    ink.some((n, i) => i % 4 === 3 && (i >> 2) % 200 >= start && (i >> 2) % 200 < end && n > 0)
  expect(hits(8, 30)).toBe(true)
  expect(hits(36, 96)).toBe(false)
  expect(hits(100, 180)).toBe(true)
  expect(ink[4 * (29 * 200 + 19) + 3]).toBe(0)
})

test('textPath follows the referenced curve, with distance, angle and clipping by glyph center', () => {
  const shape = (d: string, offset: string, body = 'A') =>
    convertSVGTextToPath(
      doc(
        `<defs><path id="base" d="${d}"/></defs><text><textPath href="#base" startOffset="${offset}">${body}</textPath></text>`,
      ),
    )
  const straight = shape('M10 40H190', '25%')
  const direct = convertSVGTextToPath(doc('<text x="55" y="40">A</text>'))
  expect(pixels(straight).equals(pixels(direct))).toBe(true)
  expect(shape('M10 40H190', '100%').toString()).not.toContain('<path')
  expect(shape('M10 40H190', '-30').toString()).not.toContain('<path')
  const down = shape('M10 0V60', '5')
  expect(down.toString()).toContain('rotate(90)')
  expect(pixels(down).some((n, i) => i % 4 === 3 && n > 0)).toBe(true)
  const curve = shape('M10 50Q90 -20 190 50', '0', 'ABC')
  expect(curve.toString().match(/rotate\(-/g)).toHaveLength(3)
})

test('pattern href cycles resolve inherited dimensions without leaking pattern geometry', () => {
  const xlink = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
  const fanOut = (k: number) => {
    let defs = '<g id="l0"/>'
    for (let i = 1; i <= k; i++) defs += `<g id="l${i}">${`<use href="#l${i - 1}"/>`.repeat(8)}</g>`
    return `<defs>${defs}</defs><use href="#l${k}"/>`
  }

  // A complete pattern pointing into a cycle does not break another painted pattern in the cycle.
  const kept =
    `<svg ${xlink} width="10" height="10"><defs>` +
    '<pattern id="c" x="0" y="0" width="4" height="4" patternTransform="translate(0)" xlink:href="#a"><rect width="4" height="4" fill="green"/></pattern>' +
    '<pattern id="a" width="4" height="4" xlink:href="#b"/>' +
    '<pattern id="b" xlink:href="#a"><rect width="4" height="4" fill="red"/></pattern>' +
    `</defs><rect width="4" height="4" fill="url(#c)"/><rect x="5" width="4" height="4" fill="url(#b) blue"/>${fanOut(6)}</svg>`
  const keptOut = convertSVGTextToPath(kept).toString()
  expect(keptOut).not.toContain('blue')
  expect(keptOut).not.toContain('<pattern')
  expect(keptOut.match(/<rect/g)).toHaveLength(2)

  // Split dimensions across a cycle succeed; missing, zero or overridden dimensions use fallback paint.
  const mixed =
    `<svg ${xlink} width="20" height="10"><defs>` +
    '<pattern id="t" href="#x"/>' +
    '<pattern id="x" width="4" href="#y"/>' +
    '<pattern id="y" height="4" href="#x"><rect width="2" height="2" fill="red"/></pattern>' +
    '<pattern id="z0" width="0" href="#y"/>' +
    '<pattern id="noH" width="4" href="#noH"/>' +
    '<clipPath id="cp"><rect width="2" height="2"/></clipPath>' +
    '</defs>' +
    '<rect width="4" height="4" fill="url(#t) blue"/>' +
    '<rect x="4" width="4" height="4" fill="url(#z0) blue"/>' +
    '<rect x="8" width="4" height="4" fill="url(#noH) green"/>' +
    '<rect x="12" width="4" height="4" fill="url(#cp) red"/>' +
    '<g fill="green"><rect x="16" width="4" height="4" fill="url(#x) blue"/></g>' +
    '<rect y="5" width="4" height="4" fill="none" stroke="url(#x) blue"/>' +
    '<rect x="5" y="5" width="4" height="4" fill="none" stroke="url(#z0) blue"/>' +
    '</svg>'
  const mixedOut = convertSVGTextToPath(mixed).toString()
  expect(mixedOut.match(/<rect/g)).toHaveLength(7)
  expect(mixedOut).toContain('<rect width="4" height="4"/>')
  expect(mixedOut).toContain('<rect x="4" width="4" height="4" fill="blue"/>')
  expect(mixedOut).toContain('<rect x="8" width="4" height="4" fill="green"/>')
  expect(mixedOut).toContain('<rect x="12" width="4" height="4" fill="red"/>')
  expect(mixedOut).toContain('<rect x="16" width="4" height="4" fill="black"/>')
  expect(mixedOut).toContain('<rect y="5" width="4" height="4" fill="none" stroke="black"/>')
  expect(mixedOut).toContain('<rect x="5" y="5" width="4" height="4" fill="none" stroke="blue"/>')

  // Long pattern href chains resolve iteratively in linear time even with many entry points.
  let chain = '<pattern id="p0" width="4" height="4"><rect width="2" height="2" fill="green"/></pattern>'
  for (let i = 1; i < 4000; i++) chain += `<pattern id="p${i}" href="#p${i - 1}"/>`
  let uses = ''
  for (let i = 0; i < 4000; i += 200) uses += `<rect width="2" height="2" fill="url(#p${i}) blue"/>`
  const chainOut = convertSVGTextToPath(
    `<svg ${xlink} width="10" height="10"><defs>${chain}</defs>${uses}</svg>`,
  ).toString()
  expect(chainOut).not.toContain('blue')
  expect(chainOut).not.toContain('<pattern')
  expect(chainOut.match(/<rect/g)).toHaveLength(20)
})

test('SVG export serializes absolute paths and one translated outline for each visible glyph', () => {
  const input = doc('<path fill="red" d="M2 3l4 5"/><text x="10" y="40" fill="#000">H </text>')
  const output = convertSVGTextToPath(input).toString()
  expect(output.startsWith('<?xml version="1.0" encoding="utf-8" ?>\n<svg ')).toBe(true)
  expect(output).toContain('<path fill="#FF0000" d="M2 3L6 8"/>')
  expect(output).toContain('<path transform="translate(10 40)" d="M')
  expect(output).toMatch(/<path transform="translate\([\d.]+ 40\)" d=""\/>/)
})

test('SVG font shorthand and a later longhand select the registered outline and size', () => {
  const draw = (style: string) =>
    convertSVGTextToPath(`<svg width="200" height="60"><text x="5" y="40" style="${style}">AV</text></svg>`)
  const standard = draw('font-family:Kart;font-size:32px;font-weight:700')
  expect(draw('--label:700 32px/1.25 Kart;font:var(--label)')).toEqual(standard)
  expect(draw('font:700 18px Kart;font-size:32px')).toEqual(standard)
})

test('middle baseline applies half the x-height once to each glyph and tspan', () => {
  const svg = convertSVGTextToPath(
    doc('<g style="dominant-baseline:middle"><text x="5" y="25">a<tspan>b</tspan></text></g>'),
  )
  const ys = [...svg.toString().matchAll(/translate\([^ ]+ ([^)]+)\)/g)].map((m) => Number(m[1]))
  expect(ys).toHaveLength(2)
  expect(ys[0]).toBeGreaterThan(31)
  expect(ys[0]).toBeLessThan(36)
  expect(ys[1]).toBe(ys[0])
})

test('a label-heavy chart keeps radial gradients at large output sizes', async () => {
  const chart = Buffer.from(`<svg width="1440" height="810" style="background:white">
    <defs><radialGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient></defs>
    <rect width="200" height="200" fill="url(#ink)"/>
    <text x="20" y="300" style="font:18px Kart">${'Revenue '.repeat(12)}</text>
  </svg>`)
  const image = new Image()
  image.src = chart
  await image.decode()
  const ctx = createCanvas(1440, 810).getContext('2d')
  ctx.drawImage(image, 0, 0, 1440, 810)
  const data = ctx.getImageData(100, 100, 1, 1).data
  expect(data[0]).toBeGreaterThan(240)
  expect(data[1]).toBe(0)
  expect(data[2]).toBeLessThan(15)
})

test('central baseline and text edges use the selected font metrics', () => {
  const ctx = createCanvas(200, 60).getContext('2d')
  ctx.font = '32px Kart'
  const m = ctx.measureText('M')
  const y = (baseline: string) =>
    Number(
      convertSVGTextToPath(doc(`<text dominant-baseline="${baseline}" y="25">M</text>`))
        .toString()
        .match(/translate\([^ ]+ ([^)]+)\)/)?.[1],
    )
  expect(y('central')).toBeCloseTo(25 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2)
  expect(y('text-before-edge')).toBeCloseTo(25 + m.fontBoundingBoxAscent)
  expect(y('text-after-edge')).toBeCloseTo(25 - m.fontBoundingBoxDescent)
})
