import { createCanvas, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

async function filter(primitives: string) {
  const bytes = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">
    <defs><filter id="effect">${primitives}</filter></defs>
    <rect width="32" height="32" fill="red" filter="url(#effect)"/>
  </svg>`)
  const c = createCanvas(32, 32).getContext('2d')
  c.drawImage(await loadImage(bytes), 0, 0)
  return (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data]
}

test('SVG color sources and blends resolve named inputs independently', async () => {
  const flood = '<feFlood flood-color="blue" result="b"/>'
  const solid = await filter(flood)
  expect(solid(0, 0)).toEqual([0, 0, 255, 255])
  const blend = await filter(`${flood}<feBlend in="SourceGraphic" in2="b" mode="screen"/>`)
  expect(blend(15, 12)).toEqual([255, 0, 255, 255])
  const out = await filter('<feComposite in="SourceGraphic" in2="SourceAlpha" operator="out"/>')
  expect(out(16, 16)).toEqual([0, 0, 0, 0])
})

test('SVG merge keeps named intermediate results in document order', async () => {
  const pixel = await filter(`<feFlood flood-color="blue"/>
    <feOffset dx="15" result="right"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="right"/></feMerge>`)
  expect(pixel(14, 16)).toEqual([255, 0, 0, 255])
  expect(pixel(15, 16)).toEqual([0, 0, 255, 255])
})

test('SVG transfer curves affect only selected channels', async () => {
  const pixel = await filter(`<feComponentTransfer>
    <feFuncR type="linear" slope="0"/>
    <feFuncG type="linear" slope="0" intercept="1"/>
    <feFuncA type="table" tableValues="0 0.5"/>
  </feComponentTransfer>`)
  expect(pixel(5, 8)).toEqual([0, 255, 0, 128])
})

test('SVG morphology erodes and dilates both axes against transparent borders', async () => {
  const erode = '<feMorphology operator="erode" radius="4 2"/>'
  const pixel = await filter(erode)
  expect(pixel(4, 1)[3]).toBe(0)
  expect(pixel(3, 2)[3]).toBe(0)
  expect(pixel(4, 2)[3]).toBe(255)
  expect(pixel(28, 2)[3]).toBe(0)
  const expand = await filter(`${erode}<feMorphology operator="dilate" radius="2"/>`)
  expect(expand(2, 0)[3]).toBe(255)
  expect(expand(1, 0)[3]).toBe(0)
})

test('SVG turbulence uses all octaves and the supplied seed', async () => {
  const options = 'type="turbulence" baseFrequency="0.1" numOctaves="2"'
  const pixel = await filter(`<feTurbulence ${options}/>`)
  expect(pixel(0, 0)[3]).toBe(43)
  expect(pixel(9, 9)[3]).toBe(0)
  const other = await filter(`<feTurbulence ${options} seed="4"/>`)
  expect(other(0, 0)).not.toEqual(pixel(0, 0))
})
