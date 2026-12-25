import {
  Canvas,
  createCanvas,
  GlobalFonts,
  loadImage,
  Path2D,
  SVGCanvas,
  SvgExportFlag,
} from '@code-a-man/bediz'
import { expect, test } from 'vitest'

const compact = SvgExportFlag.NoPrettyXML

test('SVG export consumes the page and retains the context and current path', () => {
  const canvas = createCanvas(20, 10, compact)
  expect(new Canvas(20, 10, compact)).toBeInstanceOf(SVGCanvas)
  expect(() => new Canvas(20, 10, 3 as SvgExportFlag)).toThrow()
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'blue'
  ctx.rect(1, 2, 3, 4)
  ctx.fill()
  const first = canvas.getContent().toString()
  expect(first).toContain('<path fill="blue"')
  expect(first).not.toContain('\n')
  expect(canvas.getContent().toString()).toMatch(/width="20" height="10"\/>$/)
  expect(ctx.getImageData(1, 2, 1, 1).data[3]).toBe(0)
  ctx.fill()
  expect(canvas.getContent().toString()).toBe(first)
  canvas.width = 24
  expect(ctx.fillStyle).toBe('#000000')
  expect(canvas.getContent().toString()).toContain('width="24"')
})

test('relative paths, transformed clips and gradients stay vector', () => {
  const canvas = createCanvas(80, 40, SvgExportFlag.RelativePathEncoding)
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.translate(3, 5)
  ctx.clip(new Path2D('M0 0H60V40H0Z'))
  const gradient = ctx.createLinearGradient(0, 0, 32, 1)
  gradient.addColorStop(0, 'red')
  gradient.addColorStop(1, 'blue')
  ctx.fillStyle = gradient
  ctx.fill(new Path2D('M2 3L4 4Q5 0 9 4C10 5 12 9 14 16ZM5 5H7'))
  ctx.restore()
  const svg = canvas.getContent().toString()
  expect(svg).toContain('transform="translate(3 5)"')
  expect(svg).toContain('m2 3l2 1q1 -4 5 0c1 1 3 5 5 12l-12 -13Zm3 2l2 0')
  expect(svg).toContain('<linearGradient')
  expect(svg).toContain('<clipPath')
  expect(svg).not.toContain('<image')
})

test('text escapes XML or exports glyphs as paths', () => {
  GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Export')
  for (const flag of [compact, SvgExportFlag.ConvertTextToPaths]) {
    const canvas = createCanvas(80, 40, flag)
    const ctx = canvas.getContext('2d')
    ctx.font = '13px Export'
    ctx.fillText('<A&', 0, 18)
    const xml = canvas.getContent().toString()
    if (flag === compact) expect(xml).toContain('&lt;A&amp;</text>')
    else {
      expect(xml).toContain('<path d="M')
      expect(xml).not.toContain('<text')
    }
  }
})

test('pixel operations preserve the composed image in SVG', async () => {
  const canvas = createCanvas(16, 12, compact)
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(1, 6, 0, 7, 6, 6)
  gradient.addColorStop(0, 'red')
  gradient.addColorStop(1, 'blue')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 16, 12)
  const expected = ctx.getImageData(0, 0, 16, 12).data
  expect(expected.some(Boolean)).toBe(true)
  const match = canvas
    .getContent()
    .toString()
    .match(/data:image\/png;base64,([^"]+)/)
  const image = await loadImage(Buffer.from(match?.[1] ?? '', 'base64'))
  ctx.drawImage(image, 0, 0)
  expect(ctx.getImageData(0, 0, 16, 12).data).toEqual(expected)
})

test('solid canvas snapshots match sampled bitmaps and survive changes to the source', () => {
  const render = (forceBitmap: boolean) => {
    const src = createCanvas(71, 17)
    const s = src.getContext('2d')
    const ctx = createCanvas(20, 20).getContext('2d')
    if (forceBitmap) s.beginPath()
    s.fillStyle = '#a349ef'
    s.fillRect(-2, -3, 74, 22)
    ctx.globalAlpha = 0.75
    ctx.drawImage(src, 0, 0, 71, 17, 2, 1, 9, 7)
    s.fillStyle = 'lime'
    s.fillRect(0, 0, 71, 17)
    ctx.drawImage(src, 1, 8, 8, 8)
    ctx.drawImage(src, -32, 0, 71, 17, 10, 8, 8, 8)
    return ctx.getImageData(0, 0, 20, 20).data
  }
  expect(render(false)).toEqual(render(true))
})

test('SVG embeds original pixels for scaled images, patterns and solid canvases', async () => {
  const source = createCanvas(64, 32)
  const s = source.getContext('2d')
  s.fillStyle = 'red'
  s.fillRect(0, 0, 64, 32)
  const image = await loadImage(source.encodeSync('png'))
  for (const mode of ['image', 'pattern', 'solid']) {
    const svg = createCanvas(40, 40, compact)
    const ctx = svg.getContext('2d')
    if (mode !== 'solid') ctx.imageSmoothingQuality = 'medium'
    if (mode === 'pattern') {
      const pattern = ctx.createPattern(image, 'repeat')
      if (!pattern) throw Error('missing pattern')
      pattern.setTransform({ a: 0.25, d: 0.25 })
      ctx.fillStyle = pattern
      ctx.fillRect(0, 0, 40, 40)
    } else ctx.drawImage(mode === 'image' ? image : source, 0, 0, 16, 8)
    const match = svg
      .getContent()
      .toString()
      .match(/data:image\/png;base64,([^"]+)/)
    expect(match, mode).not.toBeNull()
    const png = Buffer.from(match?.[1] ?? '', 'base64')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], mode).toEqual([64, 32])
  }
})

test('SVG pixel reads sample the original Image according to smoothing quality', async () => {
  const source = createCanvas(64, 32)
  const s = source.getContext('2d')
  s.fillStyle = 'blue'
  s.fillRect(0, 0, 64, 32)
  s.fillStyle = 'red'
  for (let x = 0; x < 64; x += 4) s.fillRect(x, 0, 1, 32)
  const image = await loadImage(source.encodeSync('png'))
  for (const quality of ['low', 'medium', 'high'] as const) {
    const ctx = createCanvas(16, 8, compact).getContext('2d')
    ctx.imageSmoothingQuality = quality
    ctx.drawImage(image, 0, 0, 16, 8)
    const expected = quality === 'medium' ? [63, 0, 191, 255] : [0, 0, 255, 255]
    expect([...ctx.getImageData(0, 0, 1, 1).data], quality).toEqual(expected)
  }
})

test('SVG reuses solid images only while their color and dimensions match', () => {
  const source = createCanvas(12, 6)
  const s = source.getContext('2d')
  const svg = createCanvas(60, 12, compact)
  const ctx = svg.getContext('2d')
  for (const [i, color] of ['red', 'blue', 'red', 'red'].entries()) {
    if (i === 3) source.width = 10
    s.fillStyle = color
    s.fillRect(0, 0, source.width, source.height)
    ctx.drawImage(source, i * 14, 0)
  }
  const xml = svg.getContent().toString()
  expect(xml.match(/data:image\/png/g)).toHaveLength(3)
  expect(xml.match(/<use /g)).toHaveLength(4)
})

test('SVG keeps vectors around repeated image crops and freezes each source revision', () => {
  const source = createCanvas(8, 4)
  const s = source.getContext('2d')
  s.fillStyle = 'red'
  s.fillRect(0, 0, 4, 4)
  s.fillStyle = 'blue'
  s.fillRect(4, 0, 4, 4)
  const svg = createCanvas(120, 80, compact)
  const ctx = svg.getContext('2d')
  ctx.fillRect(0, 0, 120, 80)
  ctx.save()
  ctx.globalAlpha = 0.5
  ctx.translate(4, 6)
  ctx.drawImage(source, 4, 0, 4, 4, 8, 10, 16, 12)
  ctx.drawImage(source, 4, 0, 4, 4, 24, 10, 16, 12)
  ctx.restore()
  s.clearRect(0, 0, 2, 2)
  ctx.drawImage(source, 0, 0)
  ctx.drawImage(source, 90, 20)
  ctx.stroke(new Path2D('M10 30H90'))
  const xml = svg.getContent().toString()
  expect(xml.match(/data:image\/png/g)).toHaveLength(2)
  expect(xml.match(/<use /g)).toHaveLength(4)
  expect(xml).toContain('<rect width="120"')
  expect(xml).toContain('<path fill="none"')
  expect(xml).toContain('opacity="0.50196081"')
  expect(xml).toContain('clip-path=')
  expect(xml).not.toContain('<image width="120"')
})
