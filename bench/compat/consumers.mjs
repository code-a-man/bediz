// Each line is compiled against both entry points. Only the module name changes.
export const examples = [
  "const png: Promise<Buffer> = canvas.encode('png', { filters: api.PngFilter.All })",
  "const filter: api.PngFilter = api.PngFilter.Sub",
  "canvas.encodeSync('png', { compressionLevel: 2, title: 'Cover' })",
  "canvas.toBuffer('image/png', { resolution: 144 })",
  "canvas.encodeSync('jpeg', { quality: 90, author: 'Ada' })",
  "const stream: ReadableStream<Buffer> = canvas.encodeStream('png')",
  "new api.Image(1, 1, { colorSpace: 'display-p3' })",
  "canvas.toBuffer('image/jpeg', { title: 'Card' })",
  "const tone: 'extended' | 'standard' | undefined = ctx.getContextAttributes().toneMapping.mode",
  "const current: api.SKRSContext2D = null! as ReturnType<api.Canvas['getContext']>",
  "const src: Uint8Array | string = new api.Image().src",
  "const bytes8: Uint8ClampedArray = ctx.getImageData(0, 0, 1, 1).data",
  "const pattern = ctx.createPattern(ctx.createImageData(2, 2), 'repeat')",
  "api.loadImage(bytes, { alt: 'Cover' })",
  "api.loadImage(new URL('data:image/png;base64,'))",
  "api.loadImage(Readable.from([bytes]))",
  "api.loadImage(new api.Image())",
  "api.loadImage(new SharedArrayBuffer(4))",
  "const frame: Float32Array = ctx.getImageData(0, 0, 1, 1, { pixelFormat: 'rgba-float32' }).data",
  "new api.ImageData<Float32Array>(new Float32Array(4), 1, 1, { pixelFormat: 'rgba-float32' })",
  "ctx.createImageData(1, 1, { pixelFormat: 'rgba-unorm8' })",
  "ctx.drawImage(svg, 0, 0, 8, 8)",
  "ctx.drawCanvas(canvas, 0, 0, 8, 8, 0, 0, 4, 4)",
  "ctx.createPattern(svg, 'repeat')",
  "ctx.roundRect(0, 0, 8, 8, new Set([1, 2]))",
  "new api.Path2D().roundRect(0, 0, 8, 8, new Set([1]))",
  "ctx.setTransform({ m11: 1, m22: 1 })",
  "const mode: 'round' | 'butt' | 'square' = ctx.lineCap",
  "const op: GlobalCompositeOperation = ctx.globalCompositeOperation",
  "ctx.fontKerning = 'none'",
  "ctx.antialias = 'none'",
  "const lost: boolean = ctx.isContextLost()",
  "const width: number = ctx.measureText('Bediz').width",
  "const image: Promise<api.Image> = api.loadImage(bytes)",
  "const page: api.CanvasRenderingContext2D = new api.PDFDocument().beginPage(8, 8)",
  "page.clip(new api.Path2D('M0 0H8V8Z'), 'evenodd')",
  "page.fill(new api.Path2D('M0 0H8V8Z'))",
  "const gifOptions: api.GifConfig = { quality: 8 }",
  "const animation: api.GifEncoderConfig = { ...gifOptions, repeat: 3 }",
  "using encoder = new api.GifEncoder(8, 8, animation)",
  "const frameOptions: api.GifFrameConfig = { delay: 60, disposal: api.GifDisposal.Previous, left: 2, top: 3 }",
  "encoder.addFrame(new Uint8Array(4), 1, 1, frameOptions)",
  "const gif: Buffer = encoder.finish()",
  "const assets: api.LottieAnimationOptions = { resourcePath: './images' }",
  "const clip: api.LottieAnimation = api.LottieAnimation.loadFromData(bytes, assets)",
  "const bounds: api.LottieRenderRect = { x: 0, y: 0, width: clip.width, height: clip.height }",
  "clip.seek(0.25)",
  "clip.seekFrame(clip.frames / 2)",
  "clip.seekTime(clip.duration)",
  "clip.render(ctx, bounds)",
  "api.LottieAnimation.loadFromFile('clip.json').render(ctx)",
  "const pdf: Buffer = new api.PDFDocument().close()",
  "const result: Buffer = api.convertSVGTextToPath('<svg/>')",
]

const adapterExamples = [
  "const compat: adapter.Canvas = adapter.createCanvas(8, 8, 'image')",
  "const compatCtor: adapter.Canvas = new adapter.Canvas(8, 8)",
  "const compatSvg: adapter.SVGCanvas = adapter.createCanvas(8, 8, 'svg')",
  "const compatCtx: adapter.Context2d = compat.getContext('2d')",
  "const compat2d: adapter.CanvasRenderingContext2D = compatCtx",
  "const compatRaw: Buffer = compat.toBuffer('raw')",
  "const compatPng: adapter.PngConfig = { compressionLevel: 3, resolution: 120 }",
  "const compatJpeg: adapter.JpegConfig = { quality: .8, progressive: true }",
  "const pngStream: adapter.PNGStream = compat.createPNGStream(compatPng)",
  "const jpgStream: adapter.JPEGStream = compat.createJPEGStream(compatJpeg)",
  "compat.toBuffer((err, out) => out.byteLength, 'image/png', compatPng)",
  "compat.toBuffer((err, out) => out.byteLength, 'image/jpeg', compatJpeg)",
  "compat.toDataURL('image/jpeg', .8, (err, url) => url.length)",
  "compat.toDataURL('image/png', (err, url) => url.length)",
  "const compatData: adapter.ImageData = adapter.createImageData(2, 2)",
  "adapter.createImageData(new Uint8ClampedArray(16), 2, 2)",
  "const compatImage: Promise<adapter.Image> = adapter.loadImage(bytes)",
  "adapter.registerFont('test.ttf', { family: 'Example', weight: 600 })",
  "adapter.deregisterAllFonts()",
  "const compatFonts: adapter.IGlobalFonts = adapter.GlobalFonts",
  "const fontCount: number = adapter.GlobalFonts.loadSystemFonts()",
  "const compatDoc: Buffer = new adapter.PDFDocument().close()",
]

export function consumer(reference, bediz) {
  // Keep value objects local to each implementation. In particular, passing
  // a native Image from one library into the other is not an import swap.
  const local = ['Canvas', 'SvgCanvas', 'SKRSContext2D', 'CanvasRenderingContext2D', 'Path2D', 'Image', 'PDFDocument', 'GifEncoder', 'LottieAnimation',
    'FontKey', 'DOMPoint', 'DOMMatrix', 'DOMRect'].filter(name => bediz.types.includes(name))
  const shared = reference.types.filter(t => !local.includes(t))
  const prelude = [
    "import * as api from 'LIBRARY'",
    "import * as adapter from 'LIBRARY/node-canvas.js'",
    "import { Readable } from 'node:stream'",
    "import type { ReadableStream } from 'node:stream/web'",
    "import type { " + local.join(', ') + " } from 'LIBRARY'",
    "import type { " + shared.join(', ') + " } from '@napi-rs/canvas'",
    "const canvas = api.createCanvas(8, 8)",
    "const ctx = canvas.getContext('2d')",
    "const svg = api.createCanvas(8, 8, api.SvgExportFlag.NoPrettyXML)",
    "const bytes = Buffer.alloc(0)",
  ]
  const checks = []
  for (const [key, overloads] of Object.entries(reference.signatures)) {
    const [owner, member] = key.split('.')
    const name = owner.replace(/^(new|typeof) /, '')
    let value = 'api.' + name
    if (member) {
      if (!owner.startsWith('typeof ') && owner !== 'GlobalFonts') value = '(null! as api.' + owner + ')'
      value += '.' + member
    }
    for (const signature of overloads) {
      const code = 'const check' + checks.length + ': { ' + signature + ' } = ' + value
      checks.push({ key, signature, code })
    }
  }
  for (const example of examples) checks.push({ example, code: example })
  for (const adapter of adapterExamples) checks.push({ adapter, code: adapter })
  return { prelude, checks }
}
