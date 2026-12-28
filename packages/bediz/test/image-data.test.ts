import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { clearAllCache, createCanvas, Image, ImageData, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('repeated writes snapshot the exact view, including changes to its last pixel', () => {
  const pixels = new Uint8ClampedArray(128 * 128 * 4 + 12).subarray(8, -4)
  pixels.fill(255)
  const input = new ImageData(pixels, 128, 128)
  const write = () => {
    const ctx = createCanvas(128, 128).getContext('2d')
    ctx.putImageData(input, 0, 0)
    return ctx
  }
  const first = write()
  const second = write()
  pixels[pixels.length - 2] = 33
  const changed = write()
  pixels.fill(0)
  clearAllCache()
  for (const ctx of [first, second]) expect(ctx.getImageData(127, 127, 1, 1).data[2]).toBe(255)
  expect(changed.getImageData(127, 127, 1, 1).data[2]).toBe(33)
})

test('reloaded PNGs keep independent state and detect rewritten input bytes', async () => {
  const make = (color: string) => {
    const canvas = createCanvas(128, 128)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 128, 128)
    return canvas.encodeSync('png', { compressionLevel: 0, filters: 8 })
  }
  const bytes = make('red')
  const first = await loadImage(bytes)
  const second = await loadImage(bytes)
  first.width = 64
  expect(second.width).toBe(128)
  const blue = make('blue')
  expect(blue.length).toBe(bytes.length)
  bytes.set(blue)
  const changed = await loadImage(bytes)
  bytes.fill(0)
  await expect(loadImage(bytes)).rejects.toThrow()
  clearAllCache()
  const ctx = createCanvas(1, 1).getContext('2d')
  const pixel = (image: Image) => {
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }
  expect(pixel(first)).toEqual([255, 0, 0, 255])
  expect(pixel(second)).toEqual([255, 0, 0, 255])
  expect(pixel(changed)).toEqual([0, 0, 255, 255])
})

test('large RGBA writes keep independent pixels across reads and async encodes', async () => {
  const width = 960
  const height = 320
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  const source = ctx.createImageData(width, height)
  source.data.fill(255)
  ctx.putImageData(source, 0, 0)
  source.data.fill(0)

  const read = ctx.getImageData(0, 0, width, height)
  expect(read.data[0]).toBe(255)
  expect(Object.keys(read)).toEqual(['data'])
  const pending = canvas.encode('png')
  read.data[0] = 42
  ctx.putImageData(read, 0, 0)
  read.data[0] = 0
  expect(ctx.getImageData(0, 0, 1, 1).data[0]).toBe(42)
  const decoded = createCanvas(1, 1).getContext('2d')
  decoded.drawImage(await loadImage(await pending), 0, 0)
  expect([...decoded.getImageData(0, 0, 1, 1).data]).toEqual([255, 255, 255, 255])
})

for (const pixelFormat of ['rgba-float16', 'rgba-float32'] as const) {
  const Pixels = pixelFormat === 'rgba-float16' ? Float16Array : Float32Array

  test(`${pixelFormat} writes normalized pixels and reads the stored premultiplied channels`, () => {
    const ctx = createCanvas(2, 1).getContext('2d')
    const pixels = new Pixels([1, 0.5, 0, 1, 0.5, 0.75, 0, 0.5])
    const image = new ImageData(pixels, 2, 1, { pixelFormat })
    expect(image.data).toBe(pixels)
    ctx.putImageData(image, 0, 0)
    pixels.fill(0)
    const bytes = ctx.getImageData(0, 0, 2, 1)
    expect(bytes.pixelFormat).toBe('rgba-unorm8')
    expect([...bytes.data]).toEqual([255, 128, 0, 255, 128, 191, 0, 128])
    const read = ctx.getImageData(0, 0, 2, 1, { pixelFormat })
    expect(read.data).toEqual(new Pixels([1, 128 / 255, 0, 1, 0.5, 0.75, 0, 128 / 255]))
    expect(read.pixelFormat).toBe(pixelFormat)

    // Float16 rounds 0.3 above the 76.5 byte boundary. Float32 lands on the even-rounding tie.
    pixels.set([0.9, 0.8, 0.7, 0.3])
    ctx.putImageData(image, 0, 0)
    const expected = pixelFormat === 'rgba-float16' ? [229, 205, 179, 77] : [232, 205, 178, 76]
    expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual(expected)
  })

  test(`${pixelFormat} supports empty copies, dirty rectangles and pattern snapshots`, () => {
    const ctx = createCanvas(2, 1).getContext('2d', { colorSpace: 'display-p3' })
    const image = ctx.createImageData(2, 1, { pixelFormat })
    image.data.set([-1, 2, 0, 1, 0.5, 0, 1, 1])
    const copy = ctx.createImageData(image)
    expect(copy.colorSpace).toBe('display-p3')
    expect(copy.pixelFormat).toBe(pixelFormat)
    expect(copy.data).toEqual(new Pixels(8))
    ctx.putImageData(image, 0, 0, 1, 0, 1, 1)
    expect([...ctx.getImageData(0, 0, 2, 1).data]).toEqual([0, 0, 0, 0, 128, 0, 255, 255])
    const pattern = ctx.createPattern(image, 'repeat')
    if (!pattern) throw new Error('Expected pattern')
    image.data.fill(0)
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, 2, 1)
    expect([...ctx.getImageData(0, 0, 2, 1).data]).toEqual([0, 255, 0, 255, 128, 0, 255, 255])
  })
}

test('pixel argument conversion distinguishes invalid types, dimensions and storage', () => {
  const ctx = createCanvas(1, 1).getContext('2d')
  const size = { name: 'IndexSizeError' }
  const state = { name: 'InvalidStateError' }
  expect(() => ctx.getImageData(0, 0, 0, 1)).toThrow(expect.objectContaining(size))
  expect(() => new ImageData(0, 1)).toThrow(expect.objectContaining(size))
  expect(() => new ImageData(new Uint8ClampedArray(4), 2)).toThrow(expect.objectContaining(size))
  expect(() => new ImageData(new Uint8ClampedArray(3), 1)).toThrow(expect.objectContaining(state))
  expect(() => new ImageData(new Float32Array(4), 1)).toThrow(expect.objectContaining(state))
  expect(() => Reflect.apply(ctx.createImageData, ctx, [2, 1, { pixelFormat: 'bad' }])).toThrow(TypeError)
  expect(() => Reflect.apply(ctx.getImageData, ctx, [])).toThrow(TypeError)
  expect(() => Reflect.apply(ctx.putImageData, ctx, [new ImageData(1, 1), 0, 0, 0])).toThrow(TypeError)
  const data = new ImageData(1, 1)
  structuredClone(data.data, { transfer: [data.data.buffer] })
  expect(() => ctx.putImageData(data, 0, 0)).toThrow(expect.objectContaining(state))
})

test('loadImage accepts streams, shared memory, URL objects and an existing image', async () => {
  const png = createCanvas(4, 2).encodeSync('png')
  const shared = new SharedArrayBuffer(png.length)
  new Uint8Array(shared).set(png)
  const url = new URL(`data:image/png;base64,${png.toString('base64')}`)
  const original = await loadImage(url)
  expect(original.currentSrc).toBe(url.href)
  const stream = Readable.from([png.subarray(0, 16), png.subarray(16)])
  for (const source of [shared, stream, original]) {
    const image = await loadImage(source, { alt: 'Cover' })
    expect(image).not.toBe(original)
    expect(image.alt).toBe('Cover')
    expect([image.naturalWidth, image.naturalHeight, image.complete]).toEqual([4, 2, true])
  }
  await expect(loadImage(Readable.from([]))).rejects.toThrow(/empty image data/)
})

test('file URLs preserve escaped paths and SVG dimensions remain distinct from the viewport', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bediz-'))
  try {
    const file = join(dir, 'a b.png')
    await writeFile(file, createCanvas(4, 2).encodeSync('png'))
    const image = await loadImage(pathToFileURL(file))
    expect(image.currentSrc).toBe(file)
    expect(image.width).toBe(4)
  } finally {
    await rm(dir, { recursive: true })
  }
  const image = new Image(6, 5, { colorSpace: 'display-p3' })
  expect(image.src).toBeNull()
  image.src = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="4"/>')
  await image.decode()
  expect([image.width, image.height, image.naturalWidth, image.naturalHeight]).toEqual([6, 5, 3, 4])
})

test('loadImage respects request headers and redirect limits', async () => {
  const png = createCanvas(3, 2).encodeSync('png')
  const server = createServer((req, res) => {
    if (req.url === '/redirect') return res.writeHead(302, { location: '/image' }).end()
    if (req.headers['x-variant'] !== 'cover') return res.writeHead(400).end()
    res.end(png)
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener')
    const url = new URL(`http://127.0.0.1:${address.port}/redirect`)
    await expect(loadImage(url, { maxRedirects: 0 })).rejects.toThrow(/302/)
    await expect(loadImage(url.href)).rejects.toThrow(/400/)
    const image = await loadImage(url, {
      maxRedirects: 1,
      requestOptions: { headers: { 'X-Variant': 'cover' } },
    })
    expect(image.naturalWidth).toBe(3)
  } finally {
    await server[Symbol.asyncDispose]()
  }
})
