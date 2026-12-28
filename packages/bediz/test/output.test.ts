import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type AvifConfig, ChromaSubsampling, createCanvas, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'
import { nativeTarget } from '../src/native/target.js'

function patternCanvas() {
  const c = createCanvas(32, 32)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(32, 32)
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      img.data.set([x * 8, y * 8, ((x ^ y) * 16) & 255, 255], (y * 32 + x) * 4)
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function sampleCanvas() {
  const c = createCanvas(64, 64)
  const ctx = c.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, 64, 64)
  gradient.addColorStop(0, 'red')
  gradient.addColorStop(1, 'blue')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  ctx.fillStyle = '#0f0'
  ctx.fillRect(10, 20, 8, 24)
  ctx.fillRect(30, 10, 24, 6)
  return c
}

function randomCanvas(alpha: boolean) {
  let seed = 7
  const next = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return seed >>> 24
  }
  const c = createCanvas(16, 16)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(16, 16)
  for (let i = 0; i < 256; i++) {
    img.data.set([next(), next(), next(), alpha && i % 4 !== 0 ? next() : 255], i * 4)
  }
  ctx.putImageData(img, 0, 0)
  return { canvas: c, pixels: [...ctx.getImageData(0, 0, 16, 16).data] }
}

function dataUrlPayload(url: string) {
  return url.slice(url.indexOf(',') + 1)
}

function dataUrlBytes(url: string) {
  return Buffer.from(dataUrlPayload(url), 'base64')
}

function colr(data: Uint8Array) {
  const buf = Buffer.from(data)
  const at = buf.indexOf('colrnclx')
  expect(at).toBeGreaterThanOrEqual(0)
  return [buf.readUInt16BE(at + 8), buf.readUInt16BE(at + 10), buf.readUInt16BE(at + 12), buf[at + 14] >> 7]
}

async function decodePixels(
  data: Uint8Array,
  w: number,
  h: number,
  colorSpace: 'srgb' | 'display-p3' = 'srgb',
) {
  const ctx = createCanvas(w, h).getContext('2d', { colorSpace })
  ctx.drawImage(await loadImage(Buffer.from(data)), 0, 0)
  return [...ctx.getImageData(0, 0, w, h).data]
}

async function readStream(stream: ReadableStream<Buffer>) {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}

test('data is a detached copy of premultiplied RGBA', () => {
  const c = createCanvas(1, 1)
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'rgba(255,64,0,0.5)'
  ctx.fillRect(0, 0, 1, 1)
  c.data().fill(0)
  expect([...c.data()]).toEqual([128, 32, 0, 128])
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([255, 64, 0, 128])
})

test.each(['png', 'gif', 'jpeg', 'webp', 'avif'] as const)(
  '%s snapshots survive resize and async export',
  async (format) => {
    const c = createCanvas(13, 3)
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 13, 3)
    const type = `image/${format}` as const
    const bytes = c.encodeSync(format, 100)
    const pending = c.encode(format, 100)
    const url = c.toDataURLAsync(type.toUpperCase(), 1)
    const blob = new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, 1))
    const converted = c.convertToBlob({ type })
    expect(c.toBuffer(type, 100)).toEqual(bytes)
    c.width = 1
    expect(await pending).toEqual(bytes)
    expect(await url).toBe(`data:${type};base64,${bytes.toString('base64')}`)
    for (const result of await Promise.all([blob, converted])) {
      expect(result?.type).toBe(type)
      expect(Buffer.from(await (result as Blob).arrayBuffer())).toEqual(bytes)
    }
    const image = await loadImage(bytes)
    expect([image.width, image.height]).toEqual([13, 3])
  },
)

test('JPEG uses 4:2:0 except at quality 100 and converts normalized quality', () => {
  const c = createCanvas(13, 7)
  const sample = (b: Buffer) => b[b.indexOf(Buffer.from([255, 192])) + 11]
  expect(sample(c.encodeSync('jpeg', { quality: 99 }))).toBe(0x22)
  expect(sample(c.encodeSync('jpeg', 100))).toBe(0x11)
  expect(c.toDataURL('IMAGE/JPEG', 0.285)).toBe(
    `data:image/jpeg;base64,${c.encodeSync('jpeg', 28).toString('base64')}`,
  )
  expect(c.toDataURL('image/jpg')).toBe(c.toDataURL())
})

test('direct RGBA export matches replay for short rows and translucent tails', () => {
  for (const width of [3, 8, 13, 15]) {
    for (const alpha of [255, 93, 0]) {
      const direct = createCanvas(width, 3)
      const replay = createCanvas(width, 3)
      const ctx = direct.getContext('2d')
      const other = replay.getContext('2d')
      const image = ctx.createImageData(width, 3)
      for (let i = 0; i < image.data.length; i += 4) image.data.set([i, 170, 255 - i, 255], i)
      image.data[image.data.length - 1] = alpha
      ctx.putImageData(image, 0, 0)
      other.putImageData(image, 0, 0)
      other.fillRect(width, 0, 1, 1)
      for (const quality of [85, 100]) {
        expect(direct.encodeSync('jpeg', quality)).toEqual(replay.encodeSync('jpeg', quality))
      }
      for (const quality of [80, 100]) {
        expect(direct.encodeSync('webp', quality)).toEqual(replay.encodeSync('webp', quality))
        const config: AvifConfig = { quality, speed: 10 }
        expect(direct.encodeSync('avif', config)).toEqual(replay.encodeSync('avif', config))
      }
    }
  }
})

test('WebP supports lossy fractional quality, lossless 100 and Chrome/Node defaults', async () => {
  const c = patternCanvas()
  const webp = (q: number) => c.toBuffer('image/webp', q)
  const webpB64 = (q: number) => webp(q).toString('base64')

  const nodeDefault = c.encodeSync('webp')
  const lossless = webp(100)
  expect(nodeDefault).toEqual(webp(92))
  expect(await c.encode('webp')).toEqual(nodeDefault)
  expect(c.toBuffer('image/webp')).toEqual(nodeDefault)
  expect(nodeDefault).not.toEqual(lossless)
  expect(lossless.includes(Buffer.from('VP8L'))).toBe(true)
  expect(nodeDefault.includes(Buffer.from('VP8L'))).toBe(false)
  expect(webp(10).length).toBeLessThan(webp(90).length)
  for (const quality of [101, 300, 356]) {
    expect(c.encodeSync('webp', quality)).toEqual(lossless)
    expect(c.toBuffer('image/webp', quality)).toEqual(lossless)
  }

  for (const quality of [undefined, 2, -0.1, '0.5', null, true, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
    expect(dataUrlPayload(c.toDataURL('image/webp', quality))).toBe(webpB64(80))
  }
  expect(dataUrlPayload(await c.toDataURLAsync('Image/WebP'))).toBe(webpB64(80))
  expect(dataUrlPayload(c.toDataURL('image/webp', 1))).toBe(webpB64(100))
  expect(dataUrlPayload(c.toDataURL('image/webp', 0.5))).toBe(webpB64(50))
  expect(dataUrlPayload(c.toDataURL('image/webp', 0))).toBe(webpB64(0))
  expect(dataUrlPayload(c.toDataURL('image/webp', -0))).toBe(webpB64(0))

  for (const quality of [0.285, 0.2899, 0.29]) {
    expect(dataUrlPayload(c.toDataURL('image/webp', quality))).toBe(webpB64(29))
  }
  const q0284 = dataUrlPayload(c.toDataURL('image/webp', 0.284))
  expect(q0284).not.toBe(webpB64(28))
  expect(q0284).not.toBe(webpB64(29))
  const q0995 = dataUrlPayload(c.toDataURL('image/webp', 0.995))
  expect(dataUrlPayload(c.toDataURL('image/webp', 0.994))).toBe(q0995)
  expect(dataUrlPayload(c.toDataURL('image/webp', 0.999))).toBe(q0995)
  expect(q0995).not.toBe(webpB64(99))
  expect(q0995).not.toBe(webpB64(100))

  const blobDefault = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/webp'))
  expect(blobDefault?.type).toBe('image/webp')
  expect(Buffer.from(await (blobDefault as Blob).arrayBuffer())).toEqual(webp(80))
  const convertedDefault = await c.convertToBlob({ type: 'image/webp' })
  expect(Buffer.from(await convertedDefault.arrayBuffer())).toEqual(lossless)
  const convertedHalf = await c.convertToBlob({ type: 'image/webp', quality: 0.5 })
  expect(Buffer.from(await convertedHalf.arrayBuffer())).toEqual(webp(50))
  const convertedNaN = await c.convertToBlob({ type: 'image/webp', quality: Number.NaN })
  expect(Buffer.from(await convertedNaN.arrayBuffer())).toEqual(webp(80))

  expect(c.toBuffer('image/webp', {} as never)).toEqual(webp(80))
  expect(c.encodeSync('webp', { quality: 50 } as never)).toEqual(webp(50))
  expect(c.encodeSync('webp', {} as never)).toEqual(webp(92))
  expect(c.toBuffer('image/jpeg', { quality: 10 } as never)).toEqual(c.toBuffer('image/jpeg', 92))

  expect(await readStream(c.encodeStream('webp'))).toEqual(nodeDefault)
  expect(await readStream(c.encodeStream('webp', 100))).toEqual(lossless)
  expect(() => (c.encodeStream as (format: string) => unknown)('avif')).toThrow(/Invalid mime/)
  expect(() => (c.encodeStream as (format: string) => unknown)('gif')).toThrow(/Invalid mime/)
  expect(() => (c.encodeStream as (format: string, q: unknown) => unknown)('png', {})).toThrow()
})

test('WebP preserves transparency, opaque contexts and converts P3 to sRGB', async () => {
  const c = createCanvas(32, 32)
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'rgba(20, 200, 100, 0.5)'
  ctx.fillRect(0, 0, 32, 32)
  const expected = [...ctx.getImageData(16, 16, 1, 1).data]
  const lossless = await decodePixels(c.encodeSync('webp', 100), 32, 32)
  const lossy = await decodePixels(c.encodeSync('webp', 80), 32, 32)
  const center = (16 * 32 + 16) * 4
  expect(lossless.slice(center, center + 4)).toEqual(expected)
  const [r, g, b, a] = lossy.slice(center, center + 4)
  expect(Math.abs(r - expected[0])).toBeLessThanOrEqual(12)
  expect(Math.abs(g - expected[1])).toBeLessThanOrEqual(12)
  expect(Math.abs(b - expected[2])).toBeLessThanOrEqual(12)
  expect(Math.abs(a - expected[3])).toBeLessThanOrEqual(4)

  const opaque = createCanvas(8, 8)
  const octx = opaque.getContext('2d', { alpha: false })
  octx.fillStyle = 'rgba(255, 0, 0, 0.5)'
  octx.fillRect(0, 0, 8, 8)
  expect((await decodePixels(opaque.encodeSync('webp', 80), 8, 8))[3]).toBe(255)
  expect((await decodePixels(opaque.encodeSync('webp', 100), 8, 8))[3]).toBe(255)

  const p3 = createCanvas(8, 8)
  const pctx = p3.getContext('2d', { colorSpace: 'display-p3' })
  pctx.fillStyle = 'rgb(32, 128, 223)'
  pctx.fillRect(0, 0, 8, 8)
  const p3Lossless = await decodePixels(p3.encodeSync('webp', 100), 8, 8)
  const p3Lossy = await decodePixels(p3.encodeSync('webp', 80), 8, 8)
  const p3Center = (4 * 8 + 4) * 4
  expect(p3Lossless.slice(p3Center, p3Center + 4)).toEqual([31, 128, 223, 255])
  const [pr, pg, pb, pa] = p3Lossy.slice(p3Center, p3Center + 4)
  expect(Math.abs(pr - 31)).toBeLessThanOrEqual(12)
  expect(Math.abs(pg - 128)).toBeLessThanOrEqual(12)
  expect(Math.abs(pb - 223)).toBeLessThanOrEqual(12)
  expect(pa).toBe(255)
})

test('AVIF reads lossless RGB and alpha from @napi-rs/canvas 1.2.1', async () => {
  const bytes = readFileSync(new URL('./fixtures/napi-rs.avif', import.meta.url))
  expect(await decodePixels(bytes, 3, 1)).toEqual([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 0, 0])
  await expect(loadImage(bytes.subarray(0, bytes.length - 1))).rejects.toMatchObject({
    name: 'EncodingError',
  })
})

test('AVIF honors quality, config options, lossless mode and clamping', async () => {
  expect(ChromaSubsampling).toEqual({ Yuv444: 0, Yuv422: 1, Yuv420: 2, Yuv400: 3 })
  const sample = sampleCanvas()
  expect(sample.toBuffer('image/avif', 10).length).toBeLessThan(sample.toBuffer('image/avif', 90).length)

  const q50 = sample.toBuffer('image/avif', { quality: 50 })
  expect(sample.toBuffer('image/avif', 50)).toEqual(q50)
  expect(sample.encodeSync('avif', 50)).toEqual(q50)
  expect(await sample.encode('avif', 50)).toEqual(q50)
  expect(dataUrlBytes(sample.toDataURL('image/avif', 0.5))).toEqual(q50)
  expect(dataUrlBytes(await sample.toDataURLAsync('IMAGE/AVIF', 0.5))).toEqual(q50)
  expect(sample.toBuffer('image/avif', 1000)).toEqual(sample.toBuffer('image/avif', 100))

  const cfg: AvifConfig = { quality: 50, speed: 10, chromaSubsampling: ChromaSubsampling.Yuv420 }
  const cfgBytes = sample.toBuffer('image/avif', cfg)
  expect(sample.encodeSync('avif', cfg)).toEqual(cfgBytes)
  expect(await sample.encode('avif', cfg)).toEqual(cfgBytes)
  expect(dataUrlBytes(sample.toDataURL('image/avif', cfg))).toEqual(cfgBytes)
  expect(dataUrlBytes(await sample.toDataURLAsync('image/avif', cfg))).toEqual(cfgBytes)

  const fastest = sample.toBuffer('image/avif', { speed: 10 }).length
  const slowest = sample.toBuffer('image/avif', { speed: 0 }).length
  expect(fastest).not.toBe(slowest)
  for (const speed of [11, 256]) {
    expect(sample.toBuffer('image/avif', { speed }).length).toBe(fastest)
  }
  for (const threads of [0, 1, 64, 65, 100]) {
    const img = await loadImage(sample.toBuffer('image/avif', { threads, speed: 10 }))
    expect([img.width, img.height]).toEqual([64, 64])
  }

  expect(() => sample.toDataURL('image/avif', { chromaSubsampling: 4 as ChromaSubsampling })).toThrow(
    /ChromaSubsampling/,
  )
  expect(() => sample.toDataURL('image/avif', { quality: 'bad' as unknown as number })).toThrow(
    /AvifConfig\.quality/,
  )

  const { canvas, pixels } = randomCanvas(false)
  const converted = await canvas.convertToBlob({ type: 'image/avif' })
  for (const data of [
    canvas.toBuffer('image/avif', 100),
    canvas.toBuffer('image/avif', { quality: 100 }),
    canvas.encodeSync('avif', 100),
    await canvas.encode('avif', 100),
    dataUrlBytes(canvas.toDataURL('image/avif', 1)),
    dataUrlBytes(await canvas.toDataURLAsync('image/avif', { quality: 100 })),
    new Uint8Array(await converted.arrayBuffer()),
  ]) {
    expect(colr(data)).toEqual([1, 13, 0, 1])
    expect(await decodePixels(data, 16, 16)).toEqual(pixels)
  }

  expect(colr(canvas.toBuffer('image/avif', 99))).toEqual([1, 13, 6, 1])
  for (const chromaSubsampling of [
    ChromaSubsampling.Yuv422,
    ChromaSubsampling.Yuv420,
    ChromaSubsampling.Yuv400,
  ]) {
    const data = canvas.toBuffer('image/avif', { quality: 100, chromaSubsampling })
    expect(colr(data)).toEqual([1, 13, 6, 1])
    const img = await loadImage(data)
    expect([img.width, img.height]).toEqual([16, 16])
  }
})

test('AVIF preserves lossless alpha, alphaQuality, transparency and opaque contexts', async () => {
  const { canvas, pixels } = randomCanvas(true)
  const alphas = (data: number[]) => data.filter((_, i) => i % 4 === 3)
  const opaque = (data: number[]) => data.filter((_, i) => i % 16 < 4)
  for (const data of [
    canvas.toBuffer('image/avif', 100),
    canvas.toBuffer('image/avif', { quality: 100 }),
    dataUrlBytes(canvas.toDataURL('image/avif', 1)),
  ]) {
    const decoded = await decodePixels(data, 16, 16)
    expect(alphas(decoded)).toEqual(alphas(pixels))
    expect(opaque(decoded)).toEqual(opaque(pixels))
  }
  const lossyAlpha = await decodePixels(
    canvas.toBuffer('image/avif', { quality: 100, alphaQuality: 50 }),
    16,
    16,
  )
  expect(alphas(lossyAlpha)).not.toEqual(alphas(pixels))

  const translucent = createCanvas(32, 32)
  const tctx = translucent.getContext('2d')
  tctx.fillStyle = 'rgba(20, 200, 100, 0.25)'
  tctx.fillRect(0, 0, 32, 32)
  const center = (16 * 32 + 16) * 4
  const [r, g, b, a] = (await decodePixels(translucent.encodeSync('avif'), 32, 32)).slice(center, center + 4)
  expect(Math.abs(r - 20)).toBeLessThanOrEqual(12)
  expect(Math.abs(g - 200)).toBeLessThanOrEqual(12)
  expect(Math.abs(b - 100)).toBeLessThanOrEqual(12)
  expect(Math.abs(a - 64)).toBeLessThanOrEqual(12)

  const noAlpha = createCanvas(8, 8)
  const octx = noAlpha.getContext('2d', { alpha: false })
  octx.fillStyle = 'rgba(255, 0, 0, 0.5)'
  octx.fillRect(0, 0, 8, 8)
  expect((await decodePixels(noAlpha.encodeSync('avif', 100), 8, 8))[3]).toBe(255)
})

test('AVIF preserves Display-P3 and sRGB color spaces via CICP', async () => {
  for (const { source, cicp, decoded } of [
    {
      source: 'display-p3' as const,
      cicp: [12, 13, 0, 1],
      decoded: {
        'display-p3': [
          [255, 0, 0, 255],
          [32, 128, 223, 255],
        ],
        srgb: [
          [255, 0, 0, 255],
          [0, 130, 230, 255],
        ],
      },
    },
    {
      source: 'srgb' as const,
      cicp: [1, 13, 0, 1],
      decoded: {
        'display-p3': [
          [234, 51, 35, 255],
          [63, 126, 216, 255],
        ],
        srgb: [
          [255, 0, 0, 255],
          [32, 128, 223, 255],
        ],
      },
    },
  ]) {
    const c = createCanvas(4, 4)
    const ctx = c.getContext('2d', { colorSpace: source })
    const img = ctx.createImageData(4, 4)
    for (let i = 0; i < 16; i++) {
      img.data.set(i % 4 < 2 ? [255, 0, 0, 255] : [32, 128, 223, 255], i * 4)
    }
    ctx.putImageData(img, 0, 0)
    for (const data of [
      c.toBuffer('image/avif', { quality: 100 }),
      c.encodeSync('avif', { quality: 100 }),
      await c.encode('avif', { quality: 100 }),
      dataUrlBytes(c.toDataURL('image/avif', 1)),
    ]) {
      expect(colr(data)).toEqual(cicp)
      for (const target of ['display-p3', 'srgb'] as const) {
        const pixels = await decodePixels(data, 4, 4, target)
        expect(pixels.slice(0, 4)).toEqual(decoded[target][0])
        expect(pixels.slice(12, 16)).toEqual(decoded[target][1])
      }
    }
  }
})

test('toBlob never reads object quality for AVIF, WebP or JPEG', async () => {
  const c = patternCanvas()
  const blobBytes = async (type: string, quality?: unknown) => {
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality))
    expect(blob?.type).toBe(type)
    return Buffer.from(await (blob as Blob).arrayBuffer())
  }
  for (const type of ['image/avif', 'image/webp', 'image/jpeg'] as const) {
    const expected = await blobBytes(type)
    const reads: string[] = []
    const getters = {
      get quality() {
        reads.push('quality')
        throw new Error('boom-quality')
      },
      get speed() {
        reads.push('speed')
        throw new Error('boom-speed')
      },
    }
    const traps: ProxyHandler<{ quality: number }> = {
      get(target, prop, receiver) {
        reads.push('proxy get')
        return Reflect.get(target, prop, receiver)
      },
      has(target, prop) {
        reads.push('proxy has')
        return Reflect.has(target, prop)
      },
      ownKeys(target) {
        reads.push('proxy ownKeys')
        return Reflect.ownKeys(target)
      },
      getOwnPropertyDescriptor(target, prop) {
        reads.push('proxy getOwnPropertyDescriptor')
        return Reflect.getOwnPropertyDescriptor(target, prop)
      },
      getPrototypeOf(target) {
        reads.push('proxy getPrototypeOf')
        return Reflect.getPrototypeOf(target)
      },
    }
    for (const quality of [getters, new Proxy({ quality: 10 }, traps), { quality: 10, speed: 0 }]) {
      expect(await blobBytes(type, quality)).toEqual(expected)
    }
    expect(reads).toEqual([])
  }
})

test('async AVIF and lossy WebP snapshots capture call-time pixels before mutation', async () => {
  const c = patternCanvas()
  const ctx = c.getContext('2d')
  const avifCfg: AvifConfig = { quality: 50, speed: 10 }
  const expectedAvif = c.encodeSync('avif', avifCfg)
  const expectedWebp = c.encodeSync('webp', 75)
  const expectedAvifUrl = c.toDataURL('image/avif', avifCfg)
  const expectedWebpUrl = c.toDataURL('image/webp', 0.75)

  const pendingAvif = c.encode('avif', avifCfg)
  const pendingWebp = c.encode('webp', 75)
  const pendingAvifUrl = c.toDataURLAsync('image/avif', avifCfg)
  const pendingWebpUrl = c.toDataURLAsync('image/webp', 0.75)
  ctx.clearRect(0, 0, 32, 32)

  expect(await pendingAvif).toEqual(expectedAvif)
  expect(await pendingWebp).toEqual(expectedWebp)
  expect(await pendingAvifUrl).toBe(expectedAvifUrl)
  expect(await pendingWebpUrl).toBe(expectedWebpUrl)
})

test('zero-sized Canvas has no pixels until resized', async () => {
  const c = createCanvas(0, 2)
  const ctx = c.getContext('2d')
  expect(c.data().length).toBe(0)
  expect(c.toDataURL()).toBe('data:,')
  expect(ctx.getImageData(0, 0, 1, 1).data).toEqual(new Uint8ClampedArray(4))
  await expect(c.encode('png')).rejects.toMatchObject({ name: 'IndexSizeError' })
  await expect(c.encode('avif')).rejects.toMatchObject({ name: 'IndexSizeError' })
  await expect(c.convertToBlob()).rejects.toMatchObject({ name: 'IndexSizeError' })
  expect(await new Promise((resolve) => c.toBlob(resolve))).toBeNull()
  expect(() => ctx.drawImage(c, 0, 0)).toThrow(/width or height/)
  expect(() => ctx.createPattern(c, 'repeat')).toThrow(/width or height/)
  c.width = 2
  expect(c.data().length).toBe(16)
})

test('stream, cancellation and saved PNG use call-time pixels', async () => {
  const c = createCanvas(256, 256)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(256, 256)
  let x = 123
  for (let i = 0; i < img.data.length; i++) {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0
    img.data[i] = i % 4 === 3 ? 255 : x >>> 24
  }
  ctx.putImageData(img, 0, 0)
  const bytes = c.encodeSync('png')
  const stream = c.encodeStream('png')
  await c.encodeStream('jpeg').cancel()
  const dir = mkdtempSync(join(tmpdir(), 'bediz-'))
  try {
    c.savePng(join(dir, 'out.png'))
    expect(readFileSync(join(dir, 'out.png')).equals(bytes)).toBe(true)
  } finally {
    rmSync(dir, { recursive: true })
  }
  c.height = 0
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk)
  expect(chunks.length).toBeGreaterThan(1)
  expect(Buffer.concat(chunks).equals(bytes)).toBe(true)
})

test.each([
  ['webp', 16383],
  ['jpeg', 65500],
] as const)('%s dimension errors follow the requested output API', async (format, limit) => {
  const mime = `image/${format}` as const
  for (const [width, height] of [
    [limit + 1, 1],
    [1, limit + 1],
  ] as const) {
    const canvas = createCanvas(width, height)
    const error = { code: 'GenericFailure', message: `Get ${format} data from surface failed` }
    expect(() => canvas.encodeSync(format, 100)).toThrow(expect.objectContaining(error))
    await expect(canvas.encode(format, 80)).rejects.toMatchObject(error)
    expect(() => canvas.toBuffer(mime, 100)).toThrow(
      expect.objectContaining({ code: 'InvalidArg', message: `encode ${mime} output failed` }),
    )
    expect(() => canvas.encodeStream(format, 80)).toThrow(
      expect.objectContaining({ code: 'GenericFailure', message: 'Encode image stream failed' }),
    )
    expect(canvas.toDataURL(mime, 1)).toBe('data:,')
    expect(await canvas.toDataURLAsync(mime, 1)).toBe('data:,')
    const blob = await canvas.convertToBlob({ type: mime, quality: 1 })
    const edge = createCanvas(Math.min(width, limit), Math.min(height, limit))
    expect(Buffer.from(await blob.arrayBuffer())).toEqual(edge.encodeSync(format, 100))
  }
})

test('queued PNG and worker encodes preserve call order and independent snapshots', async () => {
  const canvas = patternCanvas()
  const ctx = canvas.getContext('2d')
  const completed: number[] = []
  const pending = (['png', 'jpeg', 'png'] as const).map((format, i) => {
    ctx.fillStyle = ['#fa2310', '#40de93', '#a617dc'][i]
    ctx.fillRect(i, 1, 8, 9)
    const expected = format === 'png' ? canvas.encodeSync('png') : canvas.encodeSync('jpeg')
    const job = format === 'png' ? canvas.encode('png') : canvas.encode('jpeg')
    return job.then((bytes) => {
      completed.push(i)
      expect(bytes.equals(expected)).toBe(true)
    })
  })
  canvas.width = 1
  await Promise.all(pending)
  expect(completed).toEqual([0, 1, 2])
})

test('native PNG jobs reuse storage without sharing pixels between queued exports', async () => {
  const binding = createRequire(import.meta.url)(`../dist/bediz.${nativeTarget()}.node`)
  const draw = async (w: number, color: number) => {
    const h = 128
    const pixels = Buffer.alloc(w * h * 4, color)
    const commands = [{ op: 'drawImage', args: [0, w, h, 0, 0, w, h, 0, 0, w, h], text: '' }]
    const request = Buffer.from(JSON.stringify({ w, h, format: 'png', level: 1, filters: 8, commands }))
    const expected = binding.render(request, [pixels]) as Buffer
    const pending = binding.encodePng(request, [pixels])
    pixels.fill(0)
    structuredClone(pixels, { transfer: [pixels.buffer] })
    expect((await pending).equals(expected)).toBe(true)
  }
  await draw(256, 64)
  await Promise.all([draw(256, 128), draw(256, 255)])
  await draw(128, 192)
})

test('native PNG work owns its inputs and drops invalid requests without poisoning the next job', async () => {
  const binding = createRequire(import.meta.url)(`../dist/bediz.${nativeTarget()}.node`)
  const commands = Buffer.from(
    JSON.stringify({
      w: 64,
      h: 32,
      format: 'png',
      level: 6,
      filters: 248,
      commands: [{ op: 'putImageData', args: [0, 64, 32, 0, 0, 0, 0, 64, 32], text: '' }],
    }),
  )
  const pixels = Buffer.alloc(64 * 32 * 4, 255)
  const expected = binding.render(commands, [pixels]) as Buffer
  await expect(binding.encodePng(commands, [])).rejects.toThrow()
  const pending = binding.encodePng(commands, [pixels])
  commands.fill(0)
  structuredClone(pixels, { transfer: [pixels.buffer] })
  expect((await pending).equals(expected)).toBe(true)
})
