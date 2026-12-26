import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import * as bediz from '@code-a-man/bediz'
import * as compat from '@code-a-man/bediz/node-canvas'
import { afterEach, expect, test } from 'vitest'

const require = createRequire(import.meta.url)
const font = '../../assets/SpaceGrotesk-Bold.ttf'

function result<T>(start: (done: (error: Error | null, data: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    start((error, data) => (error ? reject(error) : resolve(data)))
  })
}

afterEach(() => {
  bediz.GlobalFonts.removeAll()
})

test('the node-canvas subpath shares the main classes without modifying the normal canvas', () => {
  const common = require('@code-a-man/bediz/node-canvas')
  expect(common.CanvasElement).toBe(require('@code-a-man/bediz').CanvasElement)
  expect(compat.Context2d).toBe(bediz.CanvasRenderingContext2D)
  expect(compat.Image).toBe(bediz.Image)
  expect(compat.GlobalFonts).toBe(bediz.GlobalFonts)
  const plain = bediz.createCanvas(2, 2)
  for (const canvas of [new compat.Canvas(2, 2), compat.createCanvas(2, 2, 'image')]) {
    expect(canvas).toBeInstanceOf(compat.Canvas)
    expect(canvas).toBeInstanceOf(bediz.CanvasElement)
    const ctx = canvas.getContext('2d')
    expect(ctx).toBeInstanceOf(compat.Context2d)
    expect(ctx.canvas).toBe(canvas)
    ctx.fillRect(0, 0, 1, 1)
    plain.getContext('2d').drawImage(canvas, 0, 0)
    expect(plain.data()).toEqual(canvas.toBuffer('raw'))
  }
  expect(plain).not.toHaveProperty('createPNGStream')
  expect(plain.toBuffer).toBe(bediz.Canvas.prototype.toBuffer)
})

test('SVG remains vector output and image data supports both constructors', () => {
  for (const svg of [
    compat.createCanvas(3, 2, 'svg'),
    new compat.Canvas(3, 2, bediz.SvgExportFlag.NoPrettyXML),
  ]) {
    expect(svg).toBeInstanceOf(compat.SVGCanvas)
    expect(svg).not.toHaveProperty('createJPEGStream')
    svg.getContext('2d').fillRect(0, 0, 1, 1)
    expect(svg.getContent().toString()).toContain('<svg')
  }
  // @ts-expect-error PDF creation uses the separate PDFDocument API.
  expect(() => compat.createCanvas(1, 1, 'pdf')).toThrow(/PDFDocument/)
  // @ts-expect-error Exercise the runtime check for unknown formats.
  expect(() => compat.createCanvas(1, 1, 'other')).toThrow(TypeError)
  const pixels = compat.createImageData(2, 3)
  expect(pixels).toBeInstanceOf(bediz.ImageData)
  expect(compat.createImageData(pixels.data, 3).height).toBe(2)
  expect(compat.createImageData(pixels.data, 2, 3).data).toBe(pixels.data)
})

test('PNG options and JPEG/WebP fractional quality apply to sync, callback and stream output', async () => {
  const c = compat.createCanvas(32, 16)
  const config = { compressionLevel: 1, resolution: 240, filters: 8 } as const
  const stream = c.createPNGStream(config)
  expect(stream).toBeInstanceOf(Readable)
  expect(stream).toBeInstanceOf(compat.PNGStream)
  c.getContext('2d').fillRect(1, 1, 18, 9)
  const png = c.encodeSync('png', config)
  expect(c.toBuffer()).toEqual(c.encodeSync('png'))
  expect(c.toBuffer('image/png', { ...config, title: 'ignored' })).toEqual(png)
  expect(await result<Buffer>((done) => c.toBuffer(done))).toEqual(c.toBuffer())
  expect(await result<Buffer>((done) => c.toBuffer(done, 'image/png', config))).toEqual(png)
  expect(await buffer(stream)).toEqual(png)
  const jpeg = c.createJPEGStream({ quality: 0.555 })
  expect(jpeg).toBeInstanceOf(compat.JPEGStream)
  expect(await buffer(jpeg)).toEqual(c.encodeSync('jpeg', 56))
  expect(await buffer(c.createJPEGStream())).toEqual(c.encodeSync('jpeg', 75))
  for (const format of ['jpeg', 'webp'] as const) {
    const mime = `image/${format}` as const
    expect(c.toBuffer(mime)).toEqual(c.encodeSync(format, 75))
    expect(c.toBuffer(mime, 0.555)).toEqual(c.encodeSync(format, 56))
    const bytes = await result<Buffer>((done) => c.toBuffer(done, mime, { quality: 0.22 }))
    expect(bytes).toEqual(c.encodeSync(format, 22))
    expect(await result<string>((done) => c.toDataURL(mime, done))).toBe(c.toDataURL(mime, 0.75))
    expect(await result<string>((done) => c.toDataURL(mime, 0.22, done))).toBe(c.toDataURL(mime, 0.22))
  }
  expect(await result<string>((done) => c.toDataURL(done))).toBe(c.toDataURL())
})

test('raw and invalid MIME callbacks run immediately, asynchronous failures reach consumers', async () => {
  const c = compat.createCanvas(2, 2)
  const calls: string[] = []
  c.toBuffer((error: Error | null, bytes: Buffer) => {
    expect(error).toBeNull()
    expect(bytes).toEqual(c.data())
    calls.push('raw')
  }, 'raw')
  // @ts-expect-error Invalid MIME types must reach the callback.
  c.toBuffer((error: Error) => {
    expect(error).toBeInstanceOf(TypeError)
    expect(error.message).toContain('image/invalid')
    calls.push('error')
  }, 'image/invalid')
  expect(calls).toEqual(['raw', 'error'])
  c.encode = async () => {
    throw new Error('failed encode')
  }
  await expect(result<Buffer>((done) => c.toBuffer(done))).rejects.toThrow('failed encode')
  await expect(buffer(c.createPNGStream())).rejects.toThrow('failed encode')
})

test('deregisterAllFonts removes adapter aliases while preserving independent registrations of the same file', () => {
  // @ts-expect-error Registration requires a family name.
  expect(() => compat.registerFont(font, {})).toThrow(TypeError)
  expect(() => compat.registerFont('missing.ttf', { family: 'Missing' })).toThrow(/Failed to register/)
  const fonts = bediz.GlobalFonts
  for (let attempt = 0; attempt < 2; attempt++) {
    compat.registerFont(font, { family: 'Local', weight: 'bolder', style: 'italic' })
  }
  expect(fonts.families.map(({ family }) => family)).toEqual(['Local'])
  expect(fonts.families[0].styles).toHaveLength(1)
  expect(fonts.setAlias('Local', 'Alias')).toBe(true)
  const key = fonts.registerFromPath(font, 'Shared')
  expect(key).toBeTruthy()
  compat.deregisterAllFonts()
  expect(fonts.has('Local')).toBe(false)
  expect(fonts.has('Alias')).toBe(false)
  expect(fonts.has('Shared')).toBe(true)
  compat.registerFont(font, { family: '', weight: 700 })
  if (key) expect(fonts.remove(key)).toBe(true)
  expect(fonts.has('Space Grotesk')).toBe(true)
  compat.deregisterAllFonts()
  expect(fonts.families).toEqual([])
})
