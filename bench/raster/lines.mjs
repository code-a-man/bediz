// Compare Bediz with the tiny-skia hairline fixtures and the installed Canvas.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createCanvas } from '@napi-rs/canvas'
import { PNG } from 'pngjs'

const cases = [
  ['hline-05-aa', 10, 10, 90, 10, 0.5],
  ['vline-05-aa', 10, 10, 10, 90, 0.5],
  ['clip-hline-top-aa', -1, 0, 101, 0, 1],
  ['clip-hline-bottom-aa', -1, 100, 101, 100, 1],
  ['clip-vline-left-aa', 0, -1, 0, 101, 1],
  ['clip-vline-right-aa', 100, -1, 100, 101, 1],
]
const output = execFileSync('.build/lines', ['--rgba'])
assert.equal(output.length, cases.length * 40000)
for (const [i, [name, x, y, u, v, width]] of cases.entries()) {
  const actual = output.subarray(i*40000, (i+1)*40000)
  const tiny = PNG.sync.read(readFileSync('others/tiny-skia/tests/images/hairline/' + name + '.png'))
  const ctx = createCanvas(100, 100).getContext('2d')
  ctx.strokeStyle = '#327f96c8'
  ctx.lineWidth = width
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.stroke()
  const napi = ctx.getImageData(0, 0, 100, 100)
  const overlap = (pos, lo, hi) => Math.max(0, Math.min(pos+1, hi)-Math.max(pos, lo))
  for (let j = 0; j < 10000; j++) {
    const dx = x === u ? width/2 : 0
    const dy = y === v ? width/2 : 0
    const area = overlap(j%100, x-dx, u+dx) * overlap(Math.floor(j/100), y-dy, v+dy)
    assert.equal(actual[4*j+3], Math.round(200*area), name + ' coverage at ' + j)
  }
  for (const [ref, pixels] of [['tiny-skia', tiny.data], ['napi-rs', napi.data]]) {
    assert.equal(pixels.length, actual.length)
    let rgb = 0, alpha = 0, different = 0
    for (let j = 0; j < pixels.length; j += 4) {
      const a = actual[j+3], b = pixels[j+3]
      alpha = Math.max(alpha, Math.abs(a-b))
      let delta = 0
      for (let k = j; k < j+3; k++) {
        delta = Math.max(delta, Math.abs(Math.round(actual[k]*a/255) - Math.round(pixels[k]*b/255)))
      }
      rgb = Math.max(rgb, delta)
      if (delta || a !== b) different++
    }
    console.log(name, ref, { different, alpha, rgb })
    // tiny-skia 3f723f6 draws both halves onto column 0 at the left edge.
    // Keep its measured deviation explicit. Geometry and napi-rs must agree.
    if (ref === 'tiny-skia' && name === 'clip-vline-left-aa') {
      assert.deepEqual([different, alpha, rgb], [100, 61, 36])
    } else {
      assert.equal(alpha, 0)
      assert(rgb <= 1)
    }
  }
}
