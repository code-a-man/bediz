import { createCanvas, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

async function paint(body: string) {
  const data = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32">${body}</svg>`,
  )
  const ctx = createCanvas(32, 32).getContext('2d')
  ctx.drawImage(await loadImage(data), 0, 0)
  return (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
}

test('embedded CSS respects specificity, rule order, inheritance and inline styles', async () => {
  const pixel = await paint(`
    <g class="theme"><g>
      <rect id="accent" class="icon dot" width="8" height="8"/>
      <rect class="icon" x="8" width="8" height="8" style="fill: blue"/>
      <rect class="strong" x="16" width="8" height="8" style="fill: blue"/>
    </g><circle cx="28" cy="4" r="4"/></g>
    <style>
      /* Rules may follow the elements they style. */
      #accent { fill: red }
      .theme .icon.dot { fill: yellow }
      .icon,.theme { fill: blue }
      .theme { fill: #00ff00 }
      .theme > g > rect.strong { fill: red !important; fill: blue }
    </style>`)
  expect(pixel(4, 4)).toEqual([255, 0, 0, 255])
  expect(pixel(12, 4)).toEqual([0, 0, 255, 255])
  expect(pixel(20, 4)).toEqual([255, 0, 0, 255])
  expect(pixel(28, 4)).toEqual([0, 255, 0, 255])
})

test('quoted local paint and mask references survive the CSS cascade', async () => {
  const pixel = await paint(`
    <style>.tile { fill: url("#paint"); mask: url( '#left' ) }</style>
    <defs>
      <radialGradient id="paint"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient>
      <mask id="left"><rect width="24" height="32" fill="white"/></mask>
    </defs>
    <rect class="tile" width="32" height="32"/>`)
  expect(pixel(16, 16)).toEqual([244, 0, 11, 255])
  expect(pixel(28, 16)[3]).toBe(0)
})

test('symbol instances fit their own viewport and preserve use transforms and colors', async () => {
  const pixel = await paint(`
    <defs><symbol id="tile" viewBox="1 2 4 4"><rect x="1" y="2" width="4" height="4"/></symbol></defs>
    <use href="#tile" width="16" height="8" fill="red"/>
    <use xlink:href="#tile" transform="translate(2 0)" x="14" y="16" width="12" height="12" fill="blue"/>
    <use href="#tile" width="0" height="32" fill="green"/>`)
  expect(pixel(1, 1)[3]).toBe(0)
  expect(pixel(5, 5)).toEqual([255, 0, 0, 255])
  expect(pixel(14, 5)[3]).toBe(0)
  expect(pixel(19, 18)).toEqual([0, 0, 255, 255])
  expect(pixel(27, 27)).toEqual([0, 0, 255, 255])
})

test('symbol aspect ratio none and cyclic references are bounded', async () => {
  const pixel = await paint(`
    <symbol id="box" viewBox="0 0 8 8" preserveAspectRatio="none">
      <rect width="8" height="8" fill="red"/><use href="#box"/>
    </symbol>
    <use href="#box" width="100%" height="25%"/>`)
  expect(pixel(29, 6)).toEqual([255, 0, 0, 255])
  expect(pixel(7, 10)[3]).toBe(0)
})

test('a sliced symbol stays inside its translated viewport', async () => {
  const pixel = await paint(`
    <symbol id="tile" viewBox="0 0 10 10" preserveAspectRatio="xMidYMid slice">
      <rect width="10" height="10" fill="red"/>
    </symbol>
    <use href="#tile" x="4" y="12" width="24" height="8"/>`)
  expect(pixel(6, 14)).toEqual([255, 0, 0, 255])
  expect(pixel(6, 7)[3]).toBe(0)
  expect(pixel(6, 23)[3]).toBe(0)
})

test('PNG data images retain aspect ratio, inherited opacity and both href spellings', async () => {
  const tile = createCanvas(4, 2)
  const ctx = tile.getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 4, 2)
  const png = tile.toDataURL()
  const pixel = await paint(`
    <style>.dim { opacity: .5 }</style>
    <image width="16" height="16" href="${png}"/>
    <g class="dim" transform="translate(16 0)">
      <image width="16" height="16" preserveAspectRatio="none" xlink:href="${png}"/>
    </g>
    <image y="16" width="16" href="${png}"/>
    <image x="16" y="16" width="16" xlink:href="" href="${png.slice(0, 42)} ${png.slice(42)}"/>`)
  expect(pixel(8, 3)[3]).toBe(0)
  expect(pixel(8, 4)).toEqual([255, 0, 0, 255])
  expect(pixel(24, 1)).toEqual([255, 0, 0, 128])
  expect(pixel(14, 23)).toEqual([255, 0, 0, 255])
  expect(pixel(14, 24)[3]).toBe(0)
  expect(pixel(24, 19)).toEqual([255, 0, 0, 255])
})

test('inline raster formats draw the same pixels as direct image decoding', async () => {
  const c = createCanvas(8, 8).getContext('2d')
  c.fillStyle = '#ef3952'
  c.fillRect(0, 0, 8, 8)
  const direct = createCanvas(8, 8).getContext('2d')
  for (const format of ['jpeg', 'webp', 'gif'] as const) {
    const bytes = c.canvas.encodeSync(format)
    direct.drawImage(await loadImage(bytes), 0, 0)
    const uri = `data:image/${format};base64,${bytes.toString('base64')}`
    const pixel = await paint(`
      <style>image { opacity: 1 }</style>
      <image x="2" y="2" width="8" height="8" xlink:href="${uri}"/>`)
    expect(pixel(6, 6)).toEqual([...direct.getImageData(4, 4, 1, 1).data])
    expect(pixel(1, 6)[3]).toBe(0)
  }
})

test('inline SVG images share a bounded nesting depth and retain other shapes', async () => {
  let body = '<rect width="8" height="8" fill="red"/>'
  for (let level = 1; level <= 5; level++) {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">${body}</svg>`)
    body = `<image width="8" height="8" href="data:image/svg+xml;base64,${svg.toString('base64')}"/>`
    const pixel = await paint(`${body}<rect x="10" width="4" height="4" fill="blue"/>`)
    expect(pixel(4, 4)).toEqual(level <= 4 ? [255, 0, 0, 255] : [0, 0, 0, 0])
    expect(pixel(12, 2)).toEqual([0, 0, 255, 255])
  }
})

test('image elements ignore external, empty and malformed data sources', async () => {
  const pixel = await paint(`
    <image width="32" height="32" href="https://example.invalid/test.png"/>
    <image width="32" height="32" href="data:image/svg+xml;base64,PHN2Zy8+"/>
    <image width="32" height="32" href="data:image/png;base64,AAAA"/>
    <rect width="8" height="8" fill="blue"/>`)
  expect(pixel(4, 4)).toEqual([0, 0, 255, 255])
  expect(pixel(15, 15)[3]).toBe(0)
})

test('SVG HSL presentation attributes and inline HSLA styles use CSS colors', async () => {
  const pixel = await paint(`
    <rect width="8" height="8" fill="hsl(0,100%,50%)"/>
    <rect x="8" width="8" height="8" style="fill: hsla(240,100%,50%,.5)"/>`)
  expect(pixel(4, 4)).toEqual([255, 0, 0, 255])
  expect(pixel(12, 4)).toEqual([0, 0, 255, 128])
})

test('SVG path and line dashes inherit lengths and respect dash phase', async () => {
  const pixel = await paint(`
    <g stroke="red" stroke-width="2" stroke-dasharray="4 4">
      <path d="M0 4H32"/>
      <line x1="0" x2="32" y1="10" y2="10" stroke-dashoffset="4"/>
      <path d="M0 16H32" style="stroke-dasharray:3,2,1"/>
    </g>`)
  const alpha = (y: number) => Array.from({ length: 12 }, (_, x) => Number(pixel(x, y)[3] > 0)).join('')
  expect(alpha(4)).toBe('111100001111')
  expect(alpha(10)).toBe('000011110000')
  expect(alpha(16)).toBe('111001000110')
})

function twoColors() {
  const ctx = createCanvas(2, 1).getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 1, 1)
  ctx.fillStyle = 'blue'
  ctx.fillRect(1, 0, 1, 1)
  return ctx.canvas.toDataURL()
}

test('fractional PNG edges retain subpixel coverage and bilinear texel weights', async () => {
  const image = `<image x=".25" y=".125" width="16" height="8" href="${twoColors()}"/>`
  const pixel = await paint(`${image}<g transform="translate(0 12)" opacity=".5">${image}</g>`)
  expect(pixel(0, 0)).toEqual([255, 0, 0, 168])
  expect(pixel(0, 3)).toEqual([255, 0, 0, 192])
  expect(pixel(8, 3)).toEqual([127, 0, 127, 255])
  expect(pixel(16, 3)).toEqual([0, 0, 255, 64])
  expect(pixel(0, 12)).toEqual([255, 0, 0, 84])
  expect(pixel(8, 15)).toEqual([126, 0, 126, 128])
})

test('nested SVG clips root-relative image lengths and retains group transforms', async () => {
  const pixel = await paint(`
    <g transform="translate(4 0)">
      <svg x="4" y="4" width="16" height="20" transform="scale(0)">
        <rect width="25%" height="25%" fill="lime"/>
        <image x="25%" y="25%" width="50%" height="50%" href="${twoColors()}"/>
      </svg>
    </g>`)
  expect(pixel(8, 4)).toEqual([0, 255, 0, 255])
  expect(pixel(12, 4)[3]).toBe(0)
  expect(pixel(15, 16)[3]).toBe(0)
  expect(pixel(16, 16)).toEqual([255, 0, 0, 255])
  expect(pixel(24, 16)[3]).toBe(0)
})

test('multicolor PNG blur defaults to linear RGB and honors an sRGB override', async () => {
  const blur = (attrs: string) =>
    paint(`
    <filter id="b" filterUnits="userSpaceOnUse" x="0" y="0" width="32" height="32" ${attrs}>
      <feGaussianBlur stdDeviation="2"/>
    </filter>
    <image x="8" y="12" width="16" height="8" href="${twoColors()}" filter="url(#b)"/>`)
  const linear = await blur('')
  const srgb = await blur('color-interpolation-filters="sRGB"')
  expect(linear(15, 16)).toEqual([159, 0, 133, 239])
  expect(srgb(15, 16)).toEqual([142, 0, 112, 239])
})

test('nested viewports compose parent transforms, percentages, viewBox and overflow', async () => {
  const pixel = await paint(`
    <g transform="translate(3,0)">
      <svg x="4" width="12" height="32" viewBox="0 0 3 8">
        <svg x="1" width="2" height="50%">
          <rect x="-2" width="6" height="100%" fill="red"/>
        </svg>
      </svg>
    </g>
    <svg x="12" y="20" width="8" height="8" overflow="visible">
      <rect x="-4" width="16" height="8" fill="blue"/>
    </svg>`)
  expect(pixel(10, 8)[3]).toBe(0)
  expect(pixel(11, 8)).toEqual([255, 0, 0, 255])
  expect(pixel(18, 15)).toEqual([255, 0, 0, 255])
  expect(pixel(19, 15)[3]).toBe(0)
  expect(pixel(18, 16)[3]).toBe(0)
  expect(pixel(9, 24)).toEqual([0, 0, 255, 255])
})

function filtered(primitives: string, attrs = '') {
  return paint(`
    <style>rect { filter: url(#f) }</style>
    <defs><filter id="f" filterUnits="userSpaceOnUse" x="0" y="0" width="32" height="32" ${attrs}>
      ${primitives}
    </filter></defs>
    <rect width="12" height="32" fill="red"/>`)
}

test('filter primitives chain by result name and preserve the blurred alpha channel', async () => {
  const pixel = await filtered(`
    <feGaussianBlur stdDeviation="2" result="soft"/>
    <feOffset dx="-32"/>
    <feOffset in="soft" dx="12"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0  1 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/>`)
  expect(pixel(8, 16)[3]).toBe(0)
  expect(pixel(14, 16)).toEqual([0, 255, 0, 223])
  expect(pixel(20, 16)).toEqual([0, 255, 0, 242])
})

test('color filters distinguish linear RGB, sRGB and source alpha', async () => {
  const gray = '<feColorMatrix type="saturate" values="0"/>'
  const linear = await filtered(gray)
  const srgb = await filtered(gray, 'color-interpolation-filters="sRGB"')
  const alpha = await filtered('<feOffset in="SourceAlpha" dx="0.5"/>', 'primitiveUnits="objectBoundingBox"')
  expect(linear(6, 16)).toEqual([127, 127, 127, 255])
  expect(srgb(6, 16)).toEqual([54, 54, 54, 255])
  expect(alpha(4, 16)[3]).toBe(0)
  expect(alpha(14, 16)).toEqual([0, 0, 0, 255])
})
