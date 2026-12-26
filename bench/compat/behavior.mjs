import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { isDeepStrictEqual } from 'node:util'
import { Worker } from 'node:worker_threads'
import { PNG } from 'pngjs'

const png = PNG.sync.write({ width: 2, height: 1, data: Buffer.from([255, 0, 0, 255, 0, 0, 255, 255]) })
const uri = 'data:image/png;base64,' + png.toString('base64')
const settings = {
  antialias: 'none', direction: 'rtl', fillStyle: '#ff0000', filter: 'blur(2px)',
  font: '20px serif', fontFeatureSettings: '"kern" 0', fontKerning: 'none',
  fontOpticalSizing: 'none', fontSizeAdjust: '0.5', fontStretch: 'condensed',
  fontVariantCaps: 'small-caps', fontVariantLigatures: 'none', fontVariantNumeric: 'tabular-nums',
  fontVariantPosition: 'super', fontVariationSettings: '"wght" 500', globalAlpha: 0.25,
  globalCompositeOperation: 'xor', imageSmoothingEnabled: false, imageSmoothingQuality: 'high',
  lang: 'en', letterSpacing: '2px', lineCap: 'round', lineDashOffset: 2, lineJoin: 'round',
  lineWidth: 4, miterLimit: 3, shadowBlur: 3, shadowColor: '#123456', shadowOffsetX: 5,
  shadowOffsetY: 4, strokeStyle: '#00ff00', textAlign: 'center', textBaseline: 'top',
  textRendering: 'geometricPrecision', wordSpacing: '3px',
}

function state(ctx, key, value) {
  // Writing an unknown JS property succeeds, but save/restore cannot track it.
  const initial = ctx[key]
  ctx[key] = value
  const assigned = ctx[key]
  ctx.save()
  ctx[key] = initial
  ctx.restore()
  const restored = ctx[key]
  ctx.reset()
  return [initial, assigned, restored, ctx[key]].map(v => v === undefined ? '<undefined>' : v)
}

function partialEdges(ctx, mode) {
  ctx.antialias = mode
  ctx.arc(23.5, 24.5, 17.4, 0, Math.PI * 2)
  ctx.fill()
  const pixels = ctx.getImageData(0, 0, 48, 48).data
  return pixels.some((v, i) => i % 4 === 3 && v > 0 && v < 255)
}

const fields = ['title', 'author', 'description', 'copyright', 'software', 'comment']
const tags = Object.fromEntries(fields.map(key => [key, 'Audit-' + key]))

function metadata(bytes, format) {
  // Compare both density axes and unique text markers, not compressed image bytes.
  const found = fields.filter(key => bytes.includes(tags[key]))
  const png = format === 'png'
  const offset = bytes.indexOf(png ? 'pHYs' : 'JFIF\0')
  if (offset < 0) return { found, density: null }
  const density = png
    ? [bytes.readUInt32BE(offset + 4), bytes.readUInt32BE(offset + 8), bytes[offset + 12]]
    : [bytes.readUInt16BE(offset + 8), bytes.readUInt16BE(offset + 10), bytes[offset + 7]]
  return { found, density }
}

function errorName(call) {
  try { call() } catch (error) { return error.name }
  return 'no exception'
}

// Pin both the face and language. Engines expose advances with different
// floating-point precision, so compare the short runs to 1/1000 of a pixel.
function shape(api, ctx, sample) {
  const face = readFileSync(new URL('../../assets/SpaceGrotesk-Bold.ttf', import.meta.url))
  const key = api.GlobalFonts.register(face, 'BedizAudit')
  if (!key) throw new Error('Could not register the audit font')
  try {
    ctx.font = '64px BedizAudit'
    ctx.lang = 'en'
    return sample(text => Math.round(ctx.measureText(text).width * 1000) / 1000)
  } finally {
    api.GlobalFonts.remove(key)
  }
}

const lottie = JSON.stringify({
  v: '5.7.4', fr: 10, ip: 5, op: 25, w: 30, h: 20,
  layers: [{
    ty: 4, ind: 1, ip: 5, op: 25, st: 0, sr: 1,
    ks: { p: { a: 1, k: [
      { t: 5, s: [0, 0], e: [20, 0], o: { x: 0.33, y: 0.33 }, i: { x: 0.67, y: 0.67 } },
      { t: 25, s: [20, 0] },
    ] } },
    shapes: [
      { ty: 'rc', p: { k: [3, 3] }, s: { k: [6, 6] }, r: { k: 0 } },
      { ty: 'fl', c: { k: [1, 0, 0, 1] }, o: { k: 100 } },
    ],
  }],
})

function lottieRow(ctx, y) {
  const pixels = ctx.getImageData(0, y, 48, 1).data
  return Buffer.from(pixels).toString('hex')
}

const k = value => ({ a: 0, k: value })
const pose = { p: k([0, 0, 0]), a: k([0, 0, 0]), s: k([100, 100, 100]), r: k(0), o: k(100) }
const solid = { ip: 0, op: 10, ty: 1, ind: 2, sw: 32, sh: 32, sc: '#ff0000', ks: pose }
function sampleLayers(api, ctx, layers) {
  const body = { v: '5.7.4', ip: 0, op: 10, fr: 10, w: 32, h: 32, layers }
  const animation = api.LottieAnimation.loadFromData(JSON.stringify(body))
  animation.seek(0.5)
  animation.render(ctx)
  return [5, 12, 16, 22, 28].map(x => Array.from(ctx.getImageData(x, 16, 1, 1).data))
}

function halfPixel(api, alpha) {
  const ctx = api.createCanvas(1, 1).getContext('2d', { colorType: 'float16' })
  const data = ctx.createImageData(1, 1, { pixelFormat: 'rgba-float32' })
  data.data.set([0.125, 0.5, 0.875, alpha])
  ctx.putImageData(data, 0, 0)
  return ctx
}

const probes = {
  'fonts.system': api => {
    const { families } = api.GlobalFonts
    return [families.length > 0, families.some(({ family }) => api.GlobalFonts.has(family))]
  },
  'fonts.worker': async (api, ctx, entry) => {
    const face = readFileSync(new URL('../../assets/SpaceGrotesk-Bold.ttf', import.meta.url))
    const key = api.GlobalFonts.register(face, 'AuditWorker')
    if (!key) throw new Error('Could not register the worker font')
    try {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(`
          const { parentPort, workerData } = require('node:worker_threads')
          parentPort.postMessage(require(workerData).GlobalFonts.has('AuditWorker'))
        `, { eval: true, workerData: createRequire(import.meta.url).resolve(entry) })
        worker.once('message', resolve)
        worker.once('error', reject)
        worker.once('exit', () => reject(new Error('Worker exited before reporting its fonts')))
      })
    } finally {
      api.GlobalFonts.remove(key)
    }
  },
  'pixels.large': api => {
    const ctx = api.createCanvas(8192, 4096).getContext('2d')
    ctx.fillRect(8191, 4095, 1, 1)
    return Array.from(ctx.getImageData(8191, 4095, 1, 1).data)
  },
  'paint.colorSpaces': (api, ctx) => {
    const values = ['lab(50% 50 0)', 'lch(50% 50 90)', 'oklab(.75 .1 .15)',
      'color(display-p3 .5 .4 .3)', 'color(rec2020 .5 .2 .2)']
    for (const [x, value] of values.entries()) {
      ctx.fillStyle = value
      ctx.fillRect(x, 0, 1, 1)
    }
    return Array.from(ctx.getImageData(0, 0, values.length, 1).data)
  },
  'lottie.luma': (api, ctx) => sampleLayers(api, ctx, [
    { ...solid, ind: 1, td: 1, sw: 16 }, { ...solid, tt: 3 },
  ]),
  'lottie.invertedLuma': (api, ctx) => sampleLayers(api, ctx, [
    { ...solid, ind: 1, td: 1, sw: 16, sc: '#ffffff' }, { ...solid, tt: 4 },
  ]),
  'lottie.fillEffect': (api, ctx) => {
    const ef = [0, 0, [0, 0, 1, 1], 0, 0, 0, 1].map(value => ({ v: k(value) }))
    return sampleLayers(api, ctx, [{ ...solid, ef: [{ ty: 21, en: 1, ef }] }])
  },
  'lottie.camera': (api, ctx) => sampleLayers(api, ctx, [
    { ty: 13, ind: 1, ip: 0, op: 10, ddd: 1, pe: k(100), ks: { ...pose, p: k([16, 16, -100]), a: k([16, 16, 0]) } },
    { ...solid, ddd: 1, ks: { ...pose, p: k([16, 16, 100]), a: k([16, 16, 0]) } },
  ]),
  'lottie.metadata': api => {
    const a = api.LottieAnimation.loadFromData(Buffer.from(lottie))
    return [a.width, a.height, a.version, a.fps, a.inPoint, a.outPoint, a.duration, a.frames]
  },
  'lottie.invalid': api => ['{', '{}'].map(data => errorName(() => api.LottieAnimation.loadFromData(data))),
  'lottie.destination': (api, ctx) => {
    const a = api.LottieAnimation.loadFromData(lottie)
    ctx.fillStyle = '#008000'
    ctx.fillRect(0, 0, 48, 48)
    ctx.rect(2, 2, 2, 2)
    ctx.clip()
    ctx.globalAlpha = 0.25
    ctx.translate(8, 9)
    a.render(ctx, { x: 2, y: 7, width: 42, height: 20 })
    return [ctx.globalAlpha, ctx.getTransform().e, lottieRow(ctx, 9)]
  },
  'text.ligatures': (api, ctx) => shape(api, ctx, width => {
    const values = [width('ffi'), width('office')]
    ctx.lang = 'tr-TR'
    values.push(width('ffi'), width('office'))
    ctx.lang = 'en'
    ctx.fontVariantLigatures = 'none'
    values.push(width('ffi'))
    ctx.fontFeatureSettings = '"liga" on'
    ctx.letterSpacing = '1px'
    values.push(width('ffi'))
    return values
  }),
  'text.context': (api, ctx) => shape(api, ctx, width => {
    ctx.fontKerning = 'none'
    ctx.fontVariantNumeric = 'ordinal'
    const values = [width('A'), width('1A'), width('No.')]
    ctx.fontVariantNumeric = 'diagonal-fractions'
    values.push(width('15/20'))
    return values
  }),
  'context.attributes': (_, ctx) => ctx.getContextAttributes(),
  'context.unknown': (_, ctx) => ctx.canvas.getContext('other') === null,
  'context.isContextLost': (_, ctx) => ctx.isContextLost(),
  'edges.default': (_, ctx) => partialEdges(ctx, 'default'),
  'edges.none': (_, ctx) => partialEdges(ctx, 'none'),
  'path.iterableRadii': (_, ctx) => {
    ctx.roundRect(0, 0, 20, 20, new Set([8]))
    return [ctx.isPointInPath(1, 1), ctx.isPointInPath(10, 10)]
  },
  'path.bounds': api => new api.Path2D('M1 2L8 6Z').getBounds(),
  'Path2D.iterableRadii': (api, ctx) => {
    const path = new api.Path2D()
    path.roundRect(0, 0, 20, 20, new Set([8]))
    return [ctx.isPointInPath(path, 1, 1), ctx.isPointInPath(path, 10, 10)]
  },
  'errors.ellipseRadius': (_, ctx) => errorName(() => ctx.ellipse(0, 0, 1, -1, 0, 0, 1)),
  'errors.zeroWidth': (_, ctx) => errorName(() => ctx.getImageData(0, 0, 0, 1)),
  'errors.pixelFormat': (_, ctx) => errorName(() => ctx.createImageData(1, 1, { pixelFormat: 'invalid' })),
  'errors.colorStop': (_, ctx) => errorName(() => ctx.createLinearGradient(0, 0, 1, 1).addColorStop(2, 'red')),
  'errors.arcRadius': (_, ctx) => errorName(() => ctx.arc(0, 0, -1, 0, 1)),
  'path.dash': (_, ctx) => { ctx.setLineDash([3, 2, 1]); return ctx.getLineDash() },
  'matrix.restore': (_, ctx) => {
    ctx.translate(4, 6)
    ctx.save()
    ctx.scale(2, 3)
    ctx.restore()
    return Array.from(ctx.getTransform().toFloat64Array())
  },
  'pixels.roundTrip': (_, ctx) => {
    ctx.fillStyle = '#f02010'
    ctx.fillRect(0, 0, 1, 1)
    const data = ctx.getImageData(0, 0, 1, 1)
    ctx.putImageData(data, 1, 1)
    return Array.from(ctx.getImageData(1, 1, 1, 1).data)
  },
  'pixels.float32Constructor': api => new api.ImageData(new Float32Array(4), 1, 1,
    { pixelFormat: 'rgba-float32' }).data.constructor.name,
  'pixels.float16': api => Array.from(halfPixel(api, 1).getImageData(0, 0, 1, 1, { pixelFormat: 'rgba-float32' }).data),
  'pixels.float16Blend': api => {
    const ctx = halfPixel(api, 0.375)
    ctx.globalAlpha = 0.12345
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.canvas.data())
  },
  'pixels.float32Write': (api, ctx) => {
    const data = new api.ImageData(new Float32Array([1, 0.5, 0, 1]), 1, 1, { pixelFormat: 'rgba-float32' })
    ctx.putImageData(data, 0, 0)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  },
  'image.alt': async api => (await api.loadImage(png, { alt: 'Cover' })).alt,
  'image.jpegOrientation': async api => {
    const jpeg = api.createCanvas(24, 16).encodeSync('jpeg')
    // Big-endian EXIF orientation 6 rotates the image 90 degrees clockwise.
    const app1 = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex')
    const image = await api.loadImage(Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]))
    return [image.width, image.height]
  },
  'image.ico': async (api, ctx) => {
    const directory = Buffer.from('00000100010002010000010020000000000016000000', 'hex')
    directory.writeUInt32LE(png.length, 14)
    const image = await api.loadImage(Buffer.concat([directory, png]))
    ctx.drawImage(image, 0, 0)
    return [image.width, image.height, ...ctx.getImageData(0, 0, 2, 1).data]
  },
  'output.streamBands': async api => {
    const ctx = api.createCanvas(513, 259).getContext('2d')
    ctx.fillStyle = 'lime'
    ctx.fillRect(0, 123, 513, 10)
    const parts = []
    for await (const part of ctx.canvas.encodeStream('png')) parts.push(part)
    const { data, width } = PNG.sync.read(Buffer.concat(parts))
    return [122, 123, 127, 128, 132, 133].map(y => data[4 * width * y + 1])
  },
  'output.stream': async (_, ctx) => {
    const stream = ctx.canvas.encodeStream('png')
    const parts = []
    for await (const part of stream) parts.push(part)
    return [typeof stream.getReader, PNG.sync.read(Buffer.concat(parts)).width]
  },
  'output.gif': (_, ctx) => ctx.canvas.encodeSync('gif').subarray(0, 3).toString(),
  'gif.frames': api => {
    const enc = new api.GifEncoder(6, 5, { repeat: 3, quality: 10 })
    const pixels = Uint8Array.of(255, 0, 0, 255, 0, 255, 0, 0)
    enc.addFrame(pixels, 2, 1)
    enc.addFrame(pixels, 2, 1, { left: 2, top: 4, delay: 125, disposal: api.GifDisposal.Previous })
    enc.addFrame(pixels, 2, 1, { delay: 0, disposal: api.GifDisposal.Background, transparent: 1 })
    const bytes = enc.finish()
    const parts = []
    for (let at = 0; (at = bytes.indexOf(Buffer.from([0x21, 0xf9, 4]), at)) >= 0; at += 18) {
      parts.push([bytes[at + 3], bytes.readUInt16LE(at + 4), bytes[at + 6],
        ...[9, 11, 13, 15].map(n => bytes.readUInt16LE(at + n))])
    }
    return [bytes.subarray(0, 6).toString(), bytes.readUInt16LE(6), bytes.readUInt16LE(8),
      bytes.readUInt16LE(bytes.indexOf('NETSCAPE2.0') + 13), parts, bytes.at(-1)]
  },
  'gif.lifecycle': api => {
    const enc = new api.GifEncoder(2, 1)
    const add = () => enc.addFrame(new Uint8Array(8), 2, 1)
    add()
    const counts = [enc.frameCount]
    enc.dispose()
    counts.push(enc.frameCount)
    add()
    enc.finish()
    counts.push(enc.frameCount)
    add()
    enc[Symbol.dispose]()
    return [enc.width, enc.height, ...counts, enc.frameCount, errorName(() => enc.finish())]
  },
  'gif.validation': api => {
    const enc = new api.GifEncoder(2, 1)
    const error = fn => {
      try { fn() } catch (e) { return [e.name, e.code] }
      return null
    }
    return [error(() => enc.addFrame(new Uint8Array(4), 2, 1)),
      error(() => enc.addFrame(new Uint8Array(8), 2, 1, { disposal: 3 })),
      error(() => enc.addFrame(new Uint8ClampedArray(8), 2, 1)), enc.frameCount]
  },
  'output.svg': api => {
    const svg = api.createCanvas(16, 8, api.SvgExportFlag.NoPrettyXML)
    svg.getContext('2d').fillRect(1, 1, 4, 4)
    return svg.getContent().includes('<svg')
  },
  'output.pdf': api => {
    const pdf = new api.PDFDocument()
    pdf.beginPage(16, 8).fillRect(1, 1, 4, 4)
    pdf.endPage()
    return pdf.close().subarray(0, 5).toString()
  },
}

const icons = {
  image: `<image x="2" y="2" width="2" height="1" xlink:href="${uri}"/>`,
  nested: '<svg x="12" width="12" height="32"><rect width="12" height="32" fill="red"/></svg>',
  matrix: '<filter id="f"><feColorMatrix values="0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/></filter><rect width="32" height="32" fill="red" filter="url(#f)"/>',
  offset: '<filter id="f" filterUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><feOffset dx="12"/></filter><rect width="12" height="32" fill="red" filter="url(#f)"/>',
  linear: '<defs><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="32" height="32" fill="url(#g)"/>',
  radial: '<defs><radialGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient></defs><rect width="32" height="32" fill="url(#g)"/>',
  css: '<style>.bg {fill:#ff0000}</style><rect class="bg" width="32" height="32"/>',
  use: '<defs><rect id="tile" width="12" height="12" fill="red"/></defs><use xlink:href="#tile" x="12" y="12"/>',
  mask: '<mask id="m"><rect x="12" y="12" width="12" height="12" fill="white"/></mask><rect fill="red" width="32" height="32" mask="url(#m)"/>',
  filter: '<filter id="blur"><feGaussianBlur stdDeviation="3"/></filter><rect x="9" y="9" width="14" height="14" fill="red" filter="url(#blur)"/>',
  pattern: '<defs><pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="4" height="8" fill="red"/></pattern></defs><rect width="32" height="32" fill="url(#p)"/>',
  symbol: '<defs><symbol id="logo" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill="red"/></symbol></defs><use xlink:href="#logo" width="32" height="32"/>',
}

for (const [kind, body] of Object.entries(icons)) {
  probes['svg.' + kind] = async (api, ctx) => {
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32">${body}</svg>`
    const image = await api.loadImage(Buffer.from(xml))
    ctx.drawImage(image, 0, 0)
    // Sample both sides of a mask or pattern and the Gaussian falloff.
    return [[2, 2], [16, 16], [28, 16], [7, 16]].map(([x, y]) =>
      Array.from(ctx.getImageData(x, y, 1, 1).data))
  }
}

for (const [method, values] of Object.entries({ seek: [-1, 0.5, 1, 2], seekFrame: [0, 1, 8, 20], seekTime: [0, 0.5, 2] })) {
  probes['lottie.' + method] = (api, ctx) => {
    const a = api.LottieAnimation.loadFromData(lottie)
    return values.map(value => {
      ctx.clearRect(0, 0, 48, 48)
      a[method](value)
      a.render(ctx)
      return lottieRow(ctx, 3)
    })
  }
}

for (const [key, value] of Object.entries(settings)) {
  probes['state.' + key] = (_, ctx) => state(ctx, key, value)
}
for (const pixelFormat of ['rgba-unorm8', 'rgba-float16', 'rgba-float32']) {
  for (const method of ['createImageData', 'getImageData']) {
    probes[method + '.' + pixelFormat] = (_, ctx) => {
      const args = method === 'getImageData' ? [0, 0, 2, 1] : [2, 1]
      const data = ctx[method](...args, { pixelFormat })
      return [data.pixelFormat ?? null, data.data.constructor.name, data.data.length]
    }
  }
}
for (const [name, source] of Object.entries({
  buffer: () => png,
  arrayBuffer: () => Uint8Array.from(png).buffer,
  sharedArrayBuffer: () => {
    const shared = new SharedArrayBuffer(png.length)
    new Uint8Array(shared).set(png)
    return shared
  },
  dataUri: () => uri,
  url: () => new URL(uri),
  stream: () => Readable.from([png]),
  image: api => api.loadImage(png),
})) {
  probes['loadImage.' + name] = async api => {
    const img = await api.loadImage(await source(api))
    return [img.naturalWidth, img.naturalHeight, img.complete]
  }
}
for (const format of ['png', 'jpeg']) {
  for (const method of ['encodeSync', 'encode', 'toBuffer']) {
    probes[method + '.' + format + '.metadata'] = async (_, ctx) => {
      const options = { ...tags, resolution: 144 }
      const bytes = await ctx.canvas[method](method === 'toBuffer' ? 'image/' + format : format, options)
      return metadata(bytes, format)
    }
  }
}

// Function.length selects candidates. Only observed exceptions decide compatibility.
function argumentProbes(reference) {
  const cases = {}
  for (const [group, get] of Object.entries({ context: (_, ctx) => ctx, Path2D: api => new api.Path2D() })) {
    const obj = get(reference, reference.createCanvas(1, 1).getContext('2d'))
    const descriptors = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(obj))
    for (const [name, { value }] of Object.entries(descriptors)) {
      if (name === 'constructor' || name.startsWith('_') || typeof value !== 'function' || !value.length) continue
      cases['noArgs.' + group + '.' + name] = (api, ctx) => errorName(() => get(api, ctx)[name]())
    }
  }
  return cases
}

const adapterProbes = {
  'node-canvas.streams': async (api, { canvas }) => {
    const png = await buffer(canvas.createPNGStream({ resolution: 144 }))
    const jpeg = await buffer(canvas.createJPEGStream({ quality: 0.555 }))
    return [metadata(png, 'png').density, jpeg.equals(canvas.encodeSync('jpeg', 56))]
  },
  'node-canvas.quality': (api, { canvas }) =>
    ['jpeg', 'webp'].map(format => canvas.toBuffer('image/' + format).equals(canvas.encodeSync(format, 75))),
  'node-canvas.callbacks': (api, { canvas }) => {
    const calls = []
    canvas.toBuffer((error, raw) => calls.push([error, raw.equals(canvas.data())]), 'raw')
    canvas.toBuffer(error => calls.push(error.name), 'image/invalid')
    return calls
  },
  'node-canvas.types': api => ['pdf', 'other'].map(type => errorName(() => api.createCanvas(4, 4, type))),
}

export async function behavior(reference, bediz, adapter = false) {
  const rows = []
  const cases = adapter ? adapterProbes : { ...probes, ...argumentProbes(reference) }
  for (const [name, probe] of Object.entries(cases)) {
    const run = api => probe(api, api.createCanvas(48, 48).getContext('2d'), api === reference ? '@napi-rs/canvas' : 'bediz')
    const expected = await run(reference)
    let actual
    try { actual = await run(bediz) } catch (error) { actual = { threw: error.name } }
    rows.push({ name, expected, actual, match: isDeepStrictEqual(expected, actual) })
  }
  return rows
}
