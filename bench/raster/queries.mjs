import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createCanvas, Path2D, ImageData } from '@napi-rs/canvas'

const binary = '.build/queries'
if (process.argv[2] === '--reference') {
  console.log(...reference(process.argv[3]))
  process.exit(0)
}

const got = execFileSync(binary)
const c = createCanvas(256, 256).getContext('2d')
const data = new ImageData(256, 256)
for (let a = 0; a < 256; a++) {
  for (let i = 0; i < 256; i++) data.data.set([i, 255-i, i%17, a], (a*256+i)*4)
}
c.putImageData(data, 0, 0)
let offset = 0
function comparePixels(image) {
  const pixels = Buffer.from(image.data)
  const actual = got.subarray(offset, offset + pixels.length)
  const mismatch = pixels.findIndex((v, i) => actual[i] !== v)
  assert.equal(mismatch, -1, 'ImageData mismatch at byte ' + mismatch +
    ', Bediz ' + actual[mismatch] + ', napi-rs ' + pixels[mismatch])
  offset += pixels.length
}
comparePixels(c.getImageData(0, 0, 256, 256))
c.beginPath()
c.rect(0, 0, 1, 1)
c.clip()
c.setTransform(1.5, 0, 0, 0.75, 7, 3)
c.putImageData(data, -18, -80, 56, 117, -44, -51)
comparePixels(c.getImageData(41, 41, -43, -43))
console.log(offset, 'RGBA bytes match')
const p = new Path2D()
p.rect(3, 3, 26, 32)
p.ellipse(16, 19, 10, 7, 0.45, 0, Math.PI*2)
const line = new Path2D()
line.moveTo(4, 38)
line.lineTo(20, 8)
line.lineTo(32, 35)
c.lineWidth = 5
c.lineCap = 'round'
c.lineJoin = 'miter'
c.lineDashOffset = -2
const failures = []
for (let y = 0.25; y < 48; y++) {
  for (let x = 0.25; x < 64; x++) {
    c.setLineDash([])
    const expected = [c.isPointInPath(p, x, y), c.isPointInPath(p, x, y, 'evenodd'), c.isPointInStroke(line, x, y)]
    c.setLineDash([7, 4])
    expected.push(c.isPointInStroke(line, x, y))
    expected.forEach((val, kind) => {
      const result = got[offset++]
      if (+val !== result) failures.push({ x, y, kind, val, result })
    })
  }
}
assert.equal(got.length, offset)
console.log(64*48*4, 'hit queries, mismatches:', failures.length, failures.slice(0, 6))
assert.equal(failures.length, 0)

function reference(mode) {
  const ctx = createCanvas(960, 320).getContext('2d')
  const initial = ctx.createImageData(960, 320)
  for (let i = 0; i < 960*320; i++) initial.data.set([i%251,127,56,mode === 'opaque' ? 255 : i%256], i*4)
  ctx.putImageData(initial, 0, 0)
  let start
  for (let i = 0; i < 210; i++) {
    if (i === 10) start = process.hrtime.bigint()
    const pixels = ctx.getImageData(0, 0, 960, 320)
    pixels.data[255*4] = i
    ctx.putImageData(pixels, 0, 0)
  }
  const last = ctx.getImageData(255, 0, 1, 1)
  return [Math.floor(200e9 / Number(process.hrtime.bigint()-start)), last.data[0]]
}

function measure(engine, mode) {
  const argv = engine === 'napi'
    ? [process.execPath, fileURLToPath(import.meta.url), '--reference', mode]
    : [binary, mode]
  const mac = process.platform === 'darwin'
  const timer = mac ? ['-l'] : ['-f', '%U user %S sys %M rss']
  const result = spawnSync('/usr/bin/time', [...timer, ...argv], { encoding: 'utf8' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr)
  const [fps, last] = result.stdout.trim().split(/\s+/).map(Number)
  assert.equal(last, 209)
  const [, user, sys] = result.stderr.match(/([\d.]+) user\s+([\d.]+) sys/)
  const rss = Number(result.stderr.match(/(\d+)\s+(?:maximum resident set size|rss)/)[1])
  return { fps, cpuSeconds: +user + +sys, rssMiB: rss / (mac ? 1048576 : 1024) }
}

if (process.argv.includes('--bench')) {
  for (const mode of ['opaque', 'alpha']) {
    const rows = []
    for (let round = 0; round < 5; round++) {
      const row = { mode, round: round+1 }
      for (const engine of round%2 ? ['napi', 'bediz'] : ['bediz', 'napi']) row[engine] = measure(engine, mode)
      row.ratio = row.bediz.fps/row.napi.fps
      rows.push(row)
      console.log(JSON.stringify(row))
    }
    const median = fn => rows.map(fn).sort((a,b) => a-b)[2]
    console.log(mode, 'median Bediz', median(r => r.bediz.fps), 'napi-rs', median(r => r.napi.fps),
      'paired ratio', median(r => r.ratio).toFixed(2))
  }
}
