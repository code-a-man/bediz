import type { ReadableStream } from 'node:stream/web'
import { createCanvas, PngFilter, type SKRSContext2D } from '@code-a-man/bediz'

const canvas = createCanvas(16, 16)
const ctx: SKRSContext2D = canvas.getContext('2d')
ctx.drawImage(canvas, 0, 0)
const png: Promise<Buffer> = canvas.encode('png', { filters: PngFilter.All })
void png
// @ts-expect-error drawImage requires two, four or eight numeric arguments
ctx.drawImage(canvas, 1)

import {
  DOMMatrix,
  DOMPoint,
  DOMRect,
  FillType,
  Path2D,
  PathOp,
  StrokeCap,
  StrokeJoin,
} from '@code-a-man/bediz'

const path = new Path2D()
path.setFillType(FillType.EvenOdd)
const pathBox: [number, number, number, number] = path.transform(new DOMMatrix()).getBounds()
path.isPointInPath(pathBox[0], pathBox[1], path.getFillType())
path.roundRect(0, 0, 8, 8, [1, { x: 2, y: 3 }])
ctx.setTransform(new DOMMatrix().translate(4, 4))
const gradient = ctx.createLinearGradient(0, 0, 8, 0)
gradient.addColorStop(0, 'blue')
ctx.strokeStyle = gradient
ctx.stroke(path)
new Path2D(path).trim(0, 0.75).round(1).dash(4, 2, 0).stroke({ cap: StrokeCap.Round, join: StrokeJoin.Bevel })
new Path2D(path).op(path, PathOp.Difference).simplify().asWinding()
const point = ctx.getTransform().transformPoint(new DOMPoint(4, 4))
const bounds = new DOMRect(0, 0, point.x, point.y)
ctx.isPointInPath(path, bounds.width, bounds.height)

ctx.textAlign = 'center'
ctx.direction = 'ltr'
ctx.textBaseline = 'middle'
const m: import('@code-a-man/bediz').TextMetrics = ctx.measureText('Bediz')
ctx.fillText('Bediz', 8, 8, m.width)
// @ts-expect-error text metrics are read-only
m.width = 12
// @ts-expect-error unknown baseline
ctx.textBaseline = 'center'
ctx.letterSpacing = '0.2em'
ctx.wordSpacing = '2px'
ctx.lang = 'tr'
ctx.reset()
// @ts-expect-error CSS spacing is a string
ctx.letterSpacing = 1

const stream: ReadableStream<Buffer> = canvas.encodeStream('webp', 100)
const blob: Promise<Blob> = canvas.convertToBlob({ type: 'image/gif' })
canvas.encodeSync('jpeg', { quality: 95 })
void stream
void blob

import { type SvgCanvas, SvgExportFlag } from '@code-a-man/bediz'

const svg: SvgCanvas = createCanvas(20, 10, SvgExportFlag.RelativePathEncoding)
const content: Buffer = svg.getContent()
void content

import { createCanvas as createNodeCanvas, type PNGStream } from '@code-a-man/bediz/node-canvas'

const compat = createNodeCanvas(16, 16)
ctx.drawImage(compat, 0, 0)
const imageStream: PNGStream = compat.createPNGStream({ compressionLevel: 6 })
imageStream.resume()
compat.toBuffer(
  (error, bytes) => {
    if (!error) bytes.readUInt8(0)
  },
  'image/jpeg',
  { quality: 0.75 },
)
compat.toDataURL('image/jpeg', 0.55, (error, url) => {
  if (!error) url.startsWith('data:')
})
