import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { PNG } from 'pngjs'

const require = createRequire(import.meta.url)

function fixture(api) {
  const c = api.createCanvas(32, 32).getContext('2d')
  c.fillStyle = '#2468c0'
  c.fillRect(0, 0, 32, 32)
  c.fillStyle = '#cf3341'
  c.fillRect(7, 3, 17, 21)
  c.clearRect(28, 28, 4, 4)
  return c.canvas
}

function temporary(name, action) {
  const folder = mkdtempSync(join(tmpdir(), 'canvas-audit-'))
  try { return action(join(folder, name)) }
  finally { rmSync(folder, { recursive: true, force: true }) }
}

const encoders = {
  sync: (canvas, format) => canvas.encodeSync(format),
  async: (canvas, format) => canvas.encode(format),
  buffer: (canvas, format) => canvas.toBuffer('image/' + format),
  url: (canvas, format) => Buffer.from(canvas.toDataURL('image/' + format).split(',')[1], 'base64'),
  asyncUrl: async (canvas, format) => Buffer.from((await canvas.toDataURLAsync('image/' + format)).split(',')[1], 'base64'),
  stream: (canvas, format) => buffer(canvas.encodeStream(format)),
  blob: async (canvas, format) => {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/' + format))
    return Buffer.from(await blob.arrayBuffer())
  },
  convert: async (canvas, format) => Buffer.from((await (await canvas.convertToBlob({ type: 'image/' + format })).arrayBuffer())),
}

export function media({ test, draw, reference }) {
  // Decode both exports with the same implementation. File bytes can vary with compression.
  async function decode(bytes, format) {
    if (format === 'png') return PNG.sync.read(bytes)
    const im = await reference.loadImage(bytes)
    const c = reference.createCanvas(im.width, im.height).getContext('2d')
    c.drawImage(im, 0, 0)
    return PNG.sync.read(c.canvas.encodeSync('png'))
  }
  for (const format of ['png', 'jpeg', 'webp', 'avif', 'gif']) {
    const bytes = fixture(reference).encodeSync(format)
    draw('decode/' + format, async (c, api) => {
      const image = new api.Image()
      image.src = bytes
      await image.decode()
      c.drawImage(image, 0, 0)
    })
    for (const [method, encode] of Object.entries(encoders)) {
      if (method === 'stream' && ['avif', 'gif'].includes(format)) continue
      test('encode/' + format + '/' + method, async api => decode(await encode(fixture(api), format), format), true)
    }
  }
  test('encode/png/file', api => temporary('sample.png', file => {
    fixture(api).savePng(file)
    return PNG.sync.read(readFileSync(file))
  }), true)
  for (const method of ['createPNGStream', 'createJPEGStream', 'raw']) {
    test('adapter/' + method, async api => {
      const adapter = require(api === reference ? '@napi-rs/canvas/node-canvas' : 'bediz/node-canvas')
      const canvas = fixture(adapter)
      if (method === 'raw') return { width: 32, height: 32, data: canvas.toBuffer('raw') }
      return decode(await buffer(canvas[method]()), method === 'createPNGStream' ? 'png' : 'jpeg')
    }, true)
  }
  test('gif/first-frame', api => {
    const encoder = new api.GifEncoder(32, 32)
    const c = fixture(api).getContext('2d')
    for (const color of ['red', 'green', 'blue']) {
      c.fillStyle = color
      c.fillRect(10, 10, 6, 6)
      encoder.addFrame(Buffer.from(c.getImageData(0, 0, 32, 32).data), 32, 32, { delay: 80 })
    }
    const bytes = encoder.finish()
    encoder.dispose()
    return decode(bytes, 'gif')
  }, true)
  test('pdf/annotations', api => {
    const pdf = new api.PDFDocument()
    const p = pdf.beginPage(80, 80)
    p.fillRect(4, 4, 16, 16)
    p.annotateLinkUrl(1, 2, 8, 9, 'https://example.org/')
    p.annotateLinkToDestination(6, 2, 10, 9, 'target')
    pdf.endPage()
    pdf.beginPage(80, 80).annotateNamedDestination(2, 5, 'target')
    const text = pdf.close().toString('latin1')
    return { url: text.includes('https://example.org/'), count: /\/Count\s+2\b/.test(text),
      links: text.match(/\/Subtype\s*\/Link\b/g)?.length ?? 0, destination: text.includes('/XYZ') }
  })
  for (const name of Object.keys(reference.SvgExportFlag)) {
    test('export/' + name, async api => {
      const canvas = api.createCanvas(32, 32, api.SvgExportFlag[name])
      const c = canvas.getContext('2d')
      c.fillStyle = '#2288cc'
      c.fillRect(0, 0, 32, 32)
      c.strokeStyle = 'red'
      c.setLineDash([2, 3])
      c.strokeRect(6.5, 6.5, 19, 19)
      return decode(canvas.getContent(), 'svg')
    }, true)
  }
  const k = k => ({ a: 0, k })
  const solid = { ty: 1, ip: 0, op: 20, ind: 1, sc: '#ed2211', sw: 12, sh: 12 }
  for (const [name, ks] of Object.entries({
    translate: { p: k([4, 7]) }, scale: { s: k([150, 100]) }, rotation: { r: k(30), p: k([12, 2]) },
    opacity: { o: k(33) }, skew: { sk: k(20), sa: k(30) },
    animate: { p: { a: 1, k: [{ t: 0, s: [1, 2], e: [18, 8] }, { t: 20, s: [18, 8] }] } },
  })) {
    const json = JSON.stringify({ v: '5.7.4', ip: 0, op: 20, w: 32, h: 32, fr: 10, layers: [{ ...solid, ks }] })
    draw('lottie/' + name, (c, api) => temporary('scene.json', file => {
      writeFileSync(file, json)
      const a = api.LottieAnimation.loadFromFile(file)
      a.seekFrame(10)
      a.render(c)
    }))
  }
}
