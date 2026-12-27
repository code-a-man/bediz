import { createCanvas, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

async function render(svg: string, w = 32, h = 16) {
  const image = await loadImage(Buffer.from(svg))
  const ctx = createCanvas(w, h).getContext('2d')
  ctx.drawImage(image, 0, 0, w, h)
  return (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
}

const red = [225, 29, 72, 255]
const blue = [37, 99, 235, 255]
const paper = [248, 250, 252, 255]

test('issue 2: root CSS variables and a solid background survive rasterization', async () => {
  const pixel = await render(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"
    style="background:#f8fafc">
    <style>:root { --accent: #e11d48; }</style>
    <rect x="40" y="40" width="720" height="420" fill="var(--accent, #2563eb)"/>
  </svg>`,
    800,
    500,
  )
  expect(pixel(400, 250)).toEqual(red)
  expect(pixel(2, 2)).toEqual(paper)
})

test('inline variables are case sensitive, scoped and computed before inheritance', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--A:#e11d48; --alias:var(--A)">
    <g style="--A:#2563eb">
      <rect width="8" height="16" style="fill:var(--A)" fill="black"/>
      <rect x="8" width="8" height="16" fill="var(--alias)"/>
    </g>
    <rect x="16" width="8" height="16" fill="var(--A)"/>
    <rect x="24" width="8" height="16" fill="var(--a, var(--b, rgb(37, 99, 235)))"/>
  </svg>`)
  expect(pixel(4, 8)).toEqual(blue)
  expect(pixel(12, 8)).toEqual(red)
  expect(pixel(20, 8)).toEqual(red)
  expect(pixel(28, 8)).toEqual(blue)
})

test('cycles use the outer fallback and stylesheet values reach gradient stops', async () => {
  const pixel = await render(`<svg width="32" height="16">
    <style>svg:root { --a:var(--b); --b:var(--a); --ink:#e11d48 !important }
      svg { --ink:black } stop { stop-color:var(--ink) }</style>
    <defs><linearGradient id="g"><stop/><stop offset="1"/></linearGradient></defs>
    <rect width="16" height="16" fill="var(--a, #2563eb)"/>
    <rect x="16" width="16" height="16" fill="url(#g)"/>
  </svg>`)
  expect(pixel(8, 8)).toEqual(blue)
  expect(pixel(24, 8)).toEqual(red)
})

test('background covers the viewport including margins, without inheriting the shape transform', async () => {
  const pixel = await render(`<svg width="32" height="16" viewBox="5 5 16 16" transform="translate(2 0)">
    <style>:root { background-color:var(--bg, #f8fafc) }</style>
    <rect x="5" y="5" width="8" height="8" fill="#2563eb"/>
  </svg>`)
  expect(pixel(1, 1)).toEqual(paper)
  expect(pixel(11, 1)).toEqual(blue)
  expect(pixel(31, 15)).toEqual(paper)
})

test('inline background color supports transparency and display none', async () => {
  const pixel = await render('<svg width="32" height="16" style="background:rgba(255,0,0,.5)"/>')
  expect(pixel(0, 0)).toEqual([255, 0, 0, 128])
  const hidden = await render('<svg width="32" height="16" style="display:none;background:red"/>')
  expect(hidden(0, 0)[3]).toBe(0)
})

test('issue 2: repair curly root quotes and duplicated viewBox tail only', async () => {
  for (const attrs of [
    'xmlns="“http://www.w3.org/2000/svg”" viewBox="0 0 800 500" 0 800 500”',
    'xmlns=“http://www.w3.org/2000/svg” viewBox=“0 0 800 500”',
  ]) {
    const pixel = await render(
      `<svg ${attrs}><rect x="40" y="40" width="720" height="420" fill="#2563eb"/></svg>`,
      800,
      500,
    )
    expect(pixel(400, 250)).toEqual(blue)
    expect(pixel(2, 2)[3]).toBe(0)
  }
  await expect(loadImage(Buffer.from('<svg viewBox="0 0 8 5" 1 2 3”><g></svg>'))).rejects.toMatchObject({
    name: 'EncodingError',
    message: expect.stringMatching(/SVG/),
  })
})

test('an XML declaration, mixed-case CSS, and a variable with comma-separated channels work together', async () => {
  const svg =
    '<?xml version="1.0"?>\n<svg width="8" height="8" style="--ink:37,99,235; Background:rgb(VAR(--ink))"/>'
  const ctx = createCanvas(8, 8).getContext('2d')
  ctx.drawImage(await loadImage(svg), 0, 0)
  expect([...ctx.getImageData(2, 2, 1, 1).data]).toEqual(blue)
})

test('nested SVG data images have their own palette and ignore malformed siblings', async () => {
  const child = `<svg width="8" height="8"><style>:root { --ink:#2563eb }</style>
    <rect width="8" height="8" fill="var(--ink)"/></svg>`
  const pixel = await render(`<svg width="32" height="16" style="--ink:red">
    <image width="8" height="8" href="data:image/svg+xml;base64,${Buffer.from(child).toString('base64')}"/>
    <image x="8" width="8" height="8" href="data:image/svg+xml,${encodeURIComponent(child)}"/>
    <image x="16" width="8" height="8" href="data:image/svg+xml,%ZZ"/>
    <rect x="24" width="8" height="8" fill="var(--ink)"/>
  </svg>`)
  expect(pixel(4, 4)).toEqual(blue)
  expect(pixel(12, 4)).toEqual(blue)
  expect(pixel(20, 4)[3]).toBe(0)
  expect(pixel(28, 4)).toEqual([255, 0, 0, 255])
})

test('variable expansion has a document-wide size limit', async () => {
  const defs = ['--v0:red']
  for (let i = 1; i < 24; i++) defs.push(`--v${i}:var(--v${i - 1})var(--v${i - 1})`)
  await expect(
    render(`<svg style="${defs.join(';')}"><rect fill="var(--v23)"/></svg>`),
  ).rejects.toMatchObject({ name: 'EncodingError' })
})

test('viewport and geometry lengths resolve after the CSS cascade', async () => {
  const data = Buffer.from(`<svg width="24" height="12" style="--w:16px; width:var(--w)">
    <style>:root { --size:8px } rect { width:var(--size); height:var(--size) }</style>
    <rect fill="#2563eb"/>
  </svg>`)
  const image = await loadImage(data)
  expect([image.width, image.height]).toEqual([16, 12])
  const ctx = createCanvas(16, 12).getContext('2d')
  ctx.drawImage(image, 0, 0)
  expect([...ctx.getImageData(4, 4, 1, 1).data]).toEqual(blue)
  expect(ctx.getImageData(10, 4, 1, 1).data[3]).toBe(0)
})

test('palette selectors combine :root with class and data attributes, comments and important', async () => {
  const pixel = await render(`<svg class="dark" data-theme="night" width="32" height="16"
    style="/* palette */ --secondary:#2563eb">
    <style>:root.dark[data-theme="night"] { --accent:#e11d48 ! important }
      :root.dark[data-theme="day"] { --accent:orange !important }
      :root.dark { --accent:black }</style>
    <rect width="16" height="16" fill="var(--accent)"/>
    <rect x="16" width="16" height="16" fill="var(--secondary)"/>
  </svg>`)
  expect(pixel(8, 8)).toEqual(red)
  expect(pixel(24, 8)).toEqual(blue)
})

test('gradient stops use inherited currentColor and percentage alpha', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--ink:red; color:var(--ink)">
    <defs><linearGradient id="g">
      <stop stop-color="currentColor" stop-opacity="50%"/>
      <stop offset="1" style="stop-color:currentColor;stop-opacity:50%"/>
    </linearGradient></defs>
    <rect width="32" height="16" fill="url(#g)"/>
  </svg>`)
  expect(pixel(8, 8)).toEqual([255, 0, 0, 128])
})

test('percentage opacity works on attributes, groups and CSS paints', async () => {
  const pixel = await render(`<svg width="32" height="16">
    <rect width="8" height="16" fill="red" opacity="50%"/>
    <g opacity="50%"><rect x="8" width="8" height="16" fill="red"/></g>
    <rect x="16" width="8" height="16" fill="red" style="--alpha:50%;fill-opacity:var(--alpha)"/>
    <line x1="28" x2="28" y2="16" stroke="red" stroke-width="4" stroke-opacity="50%"/>
  </svg>`)
  for (const x of [4, 12, 20, 28]) expect(pixel(x, 8)).toEqual([255, 0, 0, 128])
})

test('each use instance computes custom properties in its own inheritance scope', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--tone:blue">
    <defs><g id="tile" style="--local:var(--tone)"><rect width="8" height="16" fill="var(--local)"/></g></defs>
    <use href="#tile" style="--tone:#e11d48"/>
    <g style="--tone:#2563eb"><use x="8" href="#tile"/></g>
    <use x="16" href="#tile"/>
  </svg>`)
  expect(pixel(4, 8)).toEqual(red)
  expect(pixel(12, 8)).toEqual(blue)
  expect(pixel(20, 8)).toEqual([0, 0, 255, 255])
})

test('nested backgrounds are clipped to their viewport and stay behind artwork', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--bg:#f8fafc">
    <svg x="8" y="2" width="16" height="12" style="background:var(--bg)">
      <rect width="6" height="8" fill="#2563eb"/>
    </svg>
  </svg>`)
  expect(pixel(10, 6)).toEqual(blue)
  expect(pixel(19, 6)).toEqual(paper)
  expect(pixel(26, 6)[3]).toBe(0)
})

test('functional color fallbacks and computed palette colors survive conversion', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--ink:rgb(37,99,235)">
    <rect width="16" height="16" fill="url(#missing) var(--ink)"/>
    <rect x="16" width="16" height="16" fill="color-mix(in srgb, red, blue)"/>
  </svg>`)
  expect(pixel(4, 8)).toEqual(blue)
  expect(pixel(24, 8)).toEqual([128, 0, 128, 255])
})

test('CSS variables can drive arithmetic dimensions and pixel translations', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--width:12px">
    <rect width="calc(var(--width) - 4px)" height="16" fill="#2563eb" style="transform:translate(8px,0px)"/>
  </svg>`)
  expect(pixel(4, 8)[3]).toBe(0)
  expect(pixel(12, 8)).toEqual(blue)
  expect(pixel(18, 8)[3]).toBe(0)
})

test('a cycle inside an unused fallback still invalidates the custom property', async () => {
  const pixel = await render(`<svg width="32" height="16" style="--base:red; --a:var(--base,var(--a))">
    <rect width="32" height="16" fill="var(--a,#2563eb)"/>
  </svg>`)
  expect(pixel(8, 8)).toEqual(blue)
})

test('repair attribute delimiters without rewriting literal typography or embedded markup', async () => {
  const pixel = await render(`<?xml version="1.0"?><!-- exported icon -->
    <svg width="32" height="16">
      <title>“A quote” and ‘an apostrophe’</title>
      <desc><![CDATA[<rect fill=“black”/>]]></desc>
      <rect width=‘16’ height="16" fill=“#e11d48”/>
      <rect x="16" width="16" height="16" fill="#2563eb" aria-label="Use “blue” here"/>
    </svg>`)
  expect(pixel(6, 6)).toEqual(red)
  expect(pixel(24, 6)).toEqual(blue)
  await expect(render('<svg><rect width=“10" height="2"/></svg>')).rejects.toMatchObject({
    name: 'EncodingError',
  })
})

test('the first hidden use does not suppress a later visible instance', async () => {
  const pixel = await render(`<svg width="32" height="16">
    <defs><g id="badge"><rect width="8" height="8" fill="#2563eb" display="var(--show)"/></g></defs>
    <use href="#badge" style="--show:none"/>
    <use href="#badge" x="16" style="--show:inline"/>
  </svg>`)
  expect(pixel(2, 2)[3]).toBe(0)
  expect(pixel(18, 2)).toEqual(blue)
})

test('attribute selectors see the markup, not properties assigned by earlier rules', async () => {
  const pixel = await render(`<svg width="32" height="16">
    <style>rect { fill:#e11d48 } rect[fill] { fill:#2563eb }</style>
    <rect width="16" height="16"/><rect x="16" width="16" height="16" fill="black"/>
  </svg>`)
  expect(pixel(8, 8)).toEqual(red)
  expect(pixel(24, 8)).toEqual(blue)
})

test('calc percentages follow the enclosing viewBox in both axes', async () => {
  const pixel = await render(`<svg width="32" height="16" viewBox="0 0 64 32" style="--full:100%">
    <rect width="calc(var(--full) - 16px)" height="calc(100% - 8px)" fill="#2563eb"/>
  </svg>`)
  expect(pixel(22, 10)).toEqual(blue)
  expect(pixel(26, 10)[3]).toBe(0)
  expect(pixel(22, 14)[3]).toBe(0)
})

test('an SVG string may start with generator comments and use a functional paint fallback', async () => {
  const image = await loadImage(
    '<!-- exported -->\n<svg width="16" height="16"><rect width="16" height="16" fill="url(#absent) rgb(37,99,235)"/></svg>',
  )
  const ctx = createCanvas(16, 16).getContext('2d')
  ctx.drawImage(image, 0, 0)
  expect([...ctx.getImageData(8, 8, 1, 1).data]).toEqual(blue)
})
