import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'
import { inflateSync } from 'node:zlib'
import { Canvas, createCanvas, GlobalFonts, ImageData, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'
import { nativeTarget } from '../src/native/target.js'

const require = createRequire(import.meta.url)

test('initial dimensions preserve exact zero and default nonzero inputs converted to zero', () => {
  for (const value of [NaN, Infinity, -Infinity, -0.25, 0.5, 2 ** 32]) {
    for (const canvas of [new Canvas(value, value), createCanvas(value, value, 2)]) {
      expect([canvas.width, canvas.height]).toEqual([300, 150])
      canvas.width = value
      canvas.height = value
      expect([canvas.width, canvas.height]).toEqual([0, 0])
    }
  }
  const zero = createCanvas(0, -0)
  expect([zero.width, zero.height]).toEqual([0, 0])
})

test.each([
  [4096, 0],
  [8192, 1],
] as const)(
  '8192 × %i RGBA canvases round-trip through PNG at level %i',
  async (height, compressionLevel) => {
    const canvas = createCanvas(8192, height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(8191, height - 1, 1, 1)
    expect([...ctx.getImageData(8191, height - 1, 1, 1).data]).toEqual([255, 0, 0, 255])
    const image = await loadImage(canvas.encodeSync('png', { compressionLevel, filters: 8 }))
    expect([image.width, image.height]).toEqual([8192, height])
    const crop = createCanvas(1, 1).getContext('2d')
    crop.drawImage(image, 8191, height - 1, 1, 1, 0, 0, 1, 1)
    expect([...crop.getImageData(0, 0, 1, 1).data]).toEqual([255, 0, 0, 255])
    expect(() => createCanvas(8192, 8193)).toThrow(RangeError)
  },
  30000,
)

test('ESM, CommonJS, independent readbacks and resize', () => {
  for (const api of [{ createCanvas, Canvas }, require('@code-a-man/bediz')]) {
    const canvas = api.createCanvas(2, 1)
    expect(canvas).toBeInstanceOf(api.Canvas)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#f00'
    ctx.fillRect(0, 0, 2, 1)
    ctx.getImageData(0, 0, 1, 1).data.fill(0)
    expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([255, 0, 0, 255])
    canvas.width = 1
    expect(canvas.getContext('2d')).toBe(ctx)
    expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([0, 0, 0, 0])
  }
})

test('older runtimes support Float16 canvases and PNG metadata without newer built-ins', () => {
  const script = `
    const assert = require('node:assert/strict')
    const zlib = require('node:zlib')
    const checksum = zlib.crc32
    const Half = Float16Array
    delete zlib.crc32
    delete globalThis.Float16Array
    const { createCanvas, ImageData } = require(${JSON.stringify(require.resolve('@code-a-man/bediz'))})
    const ctx = createCanvas(1, 1).getContext('2d', { colorType: 'float16' })
    const half = { pixelFormat: 'rgba-float16' }
    const unsupported = { name: 'NotSupportedError' }
    assert.throws(() => new ImageData(1, 1, half), unsupported)
    assert.throws(() => ctx.createImageData(1, 1, half), unsupported)
    assert.throws(() => ctx.getImageData(0, 0, 1, 1, half), unsupported)
    const float = { pixelFormat: 'rgba-float32' }
    const image = new ImageData(new Float32Array([0.1, 0.5, 0, 1]), 1, 1, float)
    ctx.putImageData(image, 0, 0)
    image.data.fill(0)
    assert.deepEqual([...ctx.getImageData(0, 0, 1, 1, float).data], [0.0999755859375, 0.5, 0, 1])
    image.data.set([2 ** -24, 0.5 + 2 ** -12, 0.5 + 3 * 2 ** -12, 1])
    ctx.putImageData(image, 0, 0)
    assert.deepEqual([...ctx.getImageData(0, 0, 1, 1, float).data], [...new Half(image.data)])
    const png = ctx.canvas.encodeSync('png', { title: 'Bediz' })
    const start = png.indexOf('tEXt')
    const end = start + 4 + png.readUInt32BE(start - 4)
    assert.equal(png.readUInt32BE(end), checksum(png.subarray(start, end)))
  `
  execFileSync(process.execPath, ['-e', script])
})

test('a translucent first fill matches two adjacent fills before compositing', () => {
  const draw = (w: number) => {
    const canvas = createCanvas(6, 3)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#83b1f568'
    for (let x = 0; x < 6; x += w) ctx.fillRect(x, 0, w, 3)
    ctx.fillStyle = '#fb2350a0'
    ctx.fillRect(1, 1, 4, 2)
    return canvas.data()
  }
  expect(draw(6)).toEqual(draw(3))
})

test('PNG output uses canvas rounding for both SIMD blocks and a partial tail', () => {
  const ctx = createCanvas(9, 1).getContext('2d')
  const image = ctx.createImageData(9, 1)
  // Premultiplication stores red as 7 at alpha 42. Recovering it gives 42.5.
  for (let i = 0; i < 9; i++) image.data.set([43, 0, 0, 42], 4 * i)
  for (const replay of [false, true]) {
    if (replay) ctx.fillRect(0, 0, 9, 1)
    ctx.putImageData(image, 0, 0)
    const png = ctx.canvas.encodeSync('png', { filters: 8 })
    const at = png.indexOf('IDAT')
    const row = inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)))
    expect(row[0]).toBe(0)
    expect([...row.subarray(1)]).toEqual(Array(9).fill([42, 0, 0, 42]).flat())
  }
})

test('PNG scratch reuse preserves translucent rows, filter changes and earlier buffers', () => {
  const encode = (width: number, filters: number, replay: boolean) => {
    const canvas = createCanvas(width, 5)
    const ctx = canvas.getContext('2d')
    const data = new Uint8ClampedArray(width * 5 * 4)
    for (let i = 0; i < data.length; i++) data[i] = (i * 71 + width) & 255
    if (replay) ctx.fillRect(0, 0, width, 5)
    ctx.putImageData(new ImageData(data, width), 0, 0)
    return canvas.encodeSync('png', { compressionLevel: 1, filters })
  }
  const first = encode(129, 248, false)
  const snapshot = Buffer.from(first)
  for (const width of [1, 8, 513, 7, 32, 9]) {
    for (const mask of [8, 32, 248]) {
      expect(encode(width, mask, false)).toEqual(encode(width, mask, true))
    }
  }
  expect(first).toEqual(snapshot)
  expect(encode(129, 248, false)).toEqual(snapshot)
})

test('image, canvas and async jobs capture pixels at call time', async () => {
  const canvas = createCanvas(2, 1)
  const ctx = canvas.getContext('2d')
  const src = new ImageData(new Uint8ClampedArray([255, 0, 0, 255]), 1)
  ctx.putImageData(src, 0, 0)
  src.data.fill(0)
  ctx.drawImage(canvas, 1, 0)
  const sync = canvas.encodeSync('png')
  const pending = canvas.encode('png')
  ctx.fillStyle = 'blue'
  ctx.fillRect(0, 0, 2, 1)
  const blue = canvas.encode('png')
  expect(await pending).toEqual(sync)
  expect(await blue).toEqual(canvas.toBuffer('image/png'))
  ctx.drawImage(await loadImage(sync), 1, 0, 1, 1, 0, 0, 1, 1)
  expect([...ctx.getImageData(0, 0, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
  expect(canvas.encodeSync('jpeg')[0]).toBe(255)
})

test('clip, fill rule, state and alpha', () => {
  const ctx = createCanvas(3, 1).getContext('2d')
  ctx.save()
  ctx.rect(0, 0, 3, 1)
  ctx.rect(1, 0, 1, 1)
  ctx.clip('evenodd')
  ctx.globalAlpha = 0.5
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 3, 1)
  ctx.restore()
  expect(ctx.globalAlpha).toBe(1)
  expect([...ctx.getImageData(0, 0, 3, 1).data]).toEqual([255, 255, 255, 128, 0, 0, 0, 0, 255, 255, 255, 128])
  expect(() => ctx.arc(1, 1, -1, 0, 1)).toThrow()
})

test('invalid assets fail, registered TrueType draws Turkish letters', async () => {
  await expect(loadImage(Buffer.from('bad'))).rejects.toThrow()
  expect(GlobalFonts.register(Buffer.alloc(8), 'bad')).toBeNull()
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Card')).toBeTruthy()
  const ctx = createCanvas(80, 32).getContext('2d')
  ctx.font = 'bold 24px Card'
  ctx.fillText('İş', 1, 25)
  expect(ctx.getImageData(0, 0, 80, 32).data.some(Boolean)).toBe(true)
})

test('a worker can be the only thread to load and release the addon', () => {
  const draw = `
    const { createCanvas } = require(${JSON.stringify(require.resolve('@code-a-man/bediz'))})
    const ctx = createCanvas(2, 2).getContext('2d')
    ctx.fillRect(0, 0, 1, 1)
    if (ctx.getImageData(0, 0, 1, 1).data[3] !== 255) throw Error('pixel not drawn')
  `
  const script = `new (require('node:worker_threads').Worker)(${JSON.stringify(draw)}, { eval: true })`
  execFileSync(process.execPath, ['-e', script])
})

test('the addon loads in concurrent isolated workers', async () => {
  await Promise.all(
    [0, 1].map(
      () =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(
            `
      const {createCanvas} = require(${JSON.stringify(require.resolve('@code-a-man/bediz'))})
      for(let i=0; i<50; i++){
        const c=createCanvas(4,4)
        c.getContext('2d').fillRect(0,0,1,1)
        if(c.encodeSync('png')[0] !== 137) throw Error('invalid PNG')
      }
    `,
            { eval: true },
          )
          worker.on('error', reject)
          worker.on('exit', (code) => (code ? reject(Error(String(code))) : resolve()))
        }),
    ),
  )
})

test('blend state ignores unknown modes and honors destination-out', () => {
  const ctx = createCanvas(2, 1).getContext('2d')
  ctx.fillStyle = '#1683ad'
  ctx.fillRect(0, 0, 2, 1)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.globalCompositeOperation = 'invalid'
  expect(ctx.globalCompositeOperation).toBe('destination-out')
  ctx.fillRect(1, 0, 1, 1)
  expect([...ctx.getImageData(0, 0, 2, 1).data]).toEqual([22, 131, 173, 255, 0, 0, 0, 0])
})

test('native errors do not poison later operations', async () => {
  const { render } = require(`../dist/bediz.${nativeTarget()}.node`)
  expect(() => render()).toThrow(TypeError)
  expect(() => render(Buffer.from('bad'), [])).toThrow()
  expect(() => render('bad', [])).toThrow()
  const canvas = createCanvas(1, 1)
  expect((await canvas.encode('png'))[0]).toBe(137)
})

test.each([8, 256])('shared %ipx canvas snapshots stay immutable across queued PNG jobs', async (size) => {
  const bg = createCanvas(size, size)
  const c = createCanvas(8, 8)
  const draw = c.getContext('2d')
  const source = bg.getContext('2d')
  source.fillStyle = 'red'
  source.fillRect(0, 0, 8, 8)
  draw.drawImage(bg, 0, 0, 8, 8, 0, 0, 8, 8)
  const pending = c.encode('png')
  source.fillStyle = 'blue'
  source.fillRect(0, 0, 8, 8)
  draw.drawImage(bg, 0, 0)
  const second = c.encode('png')
  const read = async (png: Promise<Buffer>) => {
    const ctx = createCanvas(1, 1).getContext('2d')
    ctx.drawImage(await loadImage(await png), 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }
  expect(await read(pending)).toEqual([255, 0, 0, 255])
  expect(await read(second)).toEqual([0, 0, 255, 255])
})

test('shared backgrounds retain each overlay and source revision in the worker', async () => {
  const bg = createCanvas(256, 256)
  const source = bg.getContext('2d')
  await bg.encode('jpeg')
  const pending = []
  const expected = []
  for (const color of ['red', 'blue']) {
    source.fillStyle = color
    source.fillRect(0, 0, 256, 256)
    for (let x = 0; x < 4; x++) {
      const frame = createCanvas(256, 256)
      const ctx = frame.getContext('2d')
      ctx.drawImage(bg, 0, 0)
      ctx.fillRect(x, 20, 10, 10)
      expected.push(frame.toBuffer('image/png'))
      pending.push(frame.encode('png'))
    }
  }
  expect(await Promise.all(pending)).toEqual(expected)
})

test('repeated scaled sprites preserve alpha, clipping and overlap on sparse readback', () => {
  const { render } = require(`../dist/bediz.${nativeTarget()}.node`)
  const w = 13
  const h = 11
  const images = [0, 93].map((offset) =>
    Buffer.from(Array.from({ length: 12 * 12 * 4 }, (_, i) => i * 17 + offset)),
  )
  const sprite = (id: number, x: number) => ({
    op: 'drawImage',
    args: [id, 12, 12, 0, 0, 12, 12, x, 1.25, 6.75, 7.5],
    text: '',
  })
  for (const x of [7, 4.25]) {
    const pair = [sprite(0, 0.25), sprite(1, x)]
    for (const last of [x, x + 1]) {
      const draw = (op: string, args: number[]) => {
        const commands = [...pair, pair[0], sprite(1, last), { op, args, text: '' }]
        const job = { w, h, commands, format: 'raw', level: 6, filters: 248 }
        return render(Buffer.from(JSON.stringify(job)), [...images, Buffer.alloc(w * h * 4)])
      }
      expect(draw('readInto', [2])).toEqual(draw('read', [0, 0, w, h]))
    }
  }
})

test('native RGBA import validates dimensions and handles unaligned inputs and partial blocks', () => {
  const { render } = require(`../dist/bediz.${nativeTarget()}.node`)
  for (let w = 1; w <= 25; w++) {
    const data = Buffer.alloc(w * 4 + 1, 255).subarray(1)
    for (let i = 0; i < w; i++) data[i * 4] = i
    const cmd = { op: 'drawImage', text: '', args: [0, w, 1, 0, 0, w, 1, 0, 0, w, 1] }
    const request = Buffer.from(
      JSON.stringify({ w, h: 1, format: 'data', level: 6, filters: 248, commands: [cmd] }),
    )
    expect(render(request, [data])).toEqual(data)
    expect(() => render(request, [data.subarray(1)])).toThrow()
    expect(() => render(request, [data.subarray(4)])).toThrow()
    const changed = { ...cmd, args: [0, w + 1, 1, 0, 0, w, 1, 0, 0, w, 1] }
    const invalid = Buffer.from(
      JSON.stringify({ w, h: 1, format: 'data', level: 6, filters: 248, commands: [cmd, changed] }),
    )
    expect(() => render(invalid, [data])).toThrow()
  }
})

test('initial full image matches a regular draw for mixed alpha, also on replay', async () => {
  const src = createCanvas(9, 3)
  const ctx = src.getContext('2d')
  const pixels = ctx.createImageData(9, 3)
  for (let i = 0; i < 27; i++) pixels.data.set([245, i * 7, 71, (i * 37) % 256], i * 4)
  ctx.putImageData(pixels, 0, 0)
  const image = await loadImage(src.encodeSync('png'))
  const direct = createCanvas(9, 3)
  const regular = createCanvas(9, 3)
  regular.getContext('2d').save()
  for (const canvas of [direct, regular]) canvas.getContext('2d').drawImage(image, 0, 0)
  expect(direct.data()).toEqual(regular.data())
  for (const canvas of [direct, regular]) canvas.getContext('2d').drawImage(image, 1, 0)
  expect(direct.data()).toEqual(regular.data())
})

test('sprite source reuse stays local to a replay and captures each source revision', async () => {
  const src = createCanvas(3, 1)
  const p = src.getContext('2d')
  p.fillStyle = 'red'
  p.fillRect(0, 0, 1, 1)
  p.fillStyle = 'blue'
  p.fillRect(1, 0, 2, 1)
  const c = createCanvas(4, 1)
  const ctx = c.getContext('2d')
  ctx.drawImage(src, 1, 0, 1, 1, 0, 0, 1, 1)
  ctx.drawImage(src, 0, 0, 1, 1, 1, 0, 1, 1)
  p.fillStyle = 'lime'
  p.fillRect(0, 0, 3, 1)
  ctx.drawImage(src, 0, 0, 1, 1, 2, 0, 1, 1)
  ctx.drawImage(src, 2, 0, 1, 1, 3, 0, 1, 1)
  const pending = c.encode('png')
  const bytes = c.encodeSync('png')
  expect([...c.data()]).toEqual([0, 0, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255])
  src.width = 0
  c.width = 1
  expect(await pending).toEqual(bytes)
  expect([...c.data()]).toEqual([0, 0, 0, 0])
})

test('full pixel replacement preserves clip, path, state, pending output and partial writes', async () => {
  const canvas = createCanvas(3, 1)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 3, 1)
  const red = canvas.encode('png')
  ctx.save()
  ctx.rect(0, 0, 1, 1)
  ctx.clip()
  ctx.translate(1, 0)
  ctx.fillStyle = 'blue'
  const src = ctx.createImageData(3, 1)
  for (let i = 0; i < 40; i++) {
    src.data.set([0, i, 0, 255, 200, 20, 100, 128, 0, i, 0, 255])
    ctx.putImageData(src, 0, 0)
  }
  src.data.fill(0)
  ctx.fill()
  ctx.restore()
  ctx.putImageData(src, 0, 0, 2, 0, 1, 1)
  expect([...ctx.getImageData(0, 0, 3, 1).data]).toEqual([0, 0, 255, 255, 199, 20, 100, 128, 0, 0, 0, 0])
  ctx.drawImage(await loadImage(await red), 0, 0)
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([255, 0, 0, 255])
})
