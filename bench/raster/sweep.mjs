// Evaluate the gradient at pixel centers independently of all three renderers.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

function draw(create, start, end) {
  const ctx = create(256, 256).getContext('2d')
  const g = ctx.createConicGradient(0, 128, 128)
  g.addColorStop(start / 360, 'black')
  g.addColorStop(end / 360, 'white')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  return ctx.getImageData(0, 0, 256, 256).data
}

const angles = Float64Array.from({length: 256 * 256}, (_, i) => {
  const x = i % 256 + 0.5 - 128
  const y = Math.floor(i / 256) + 0.5 - 128
  return (360 + Math.atan2(y, x) * 180 / Math.PI) % 360
})

const results = []
for (const [start, end] of [[0, 360], [135, 225], [0, 90], [44.5, 45.5]]) {
  const tiny = execFileSync('.build/tiny-check/target/release/examples/tiny-sweep', [String(start), String(end)])
  for (const [name, data] of [['bediz', draw(bediz, start, end)], ['napi-rs', draw(napi, start, end)], ['tiny-skia', tiny]]) {
    assert.equal(data.length, 256 * 256 * 4)
    let max = 0, aboveOne = 0
    for (let i = 0; i < data.length; i += 4) {
      const t = (angles[i / 4] - start) / (end - start)
      const expected = Math.round(255 * Math.min(1, Math.max(0, t)))
      assert.equal(data[i+3], 255)
      const error = Math.max(...[0, 1, 2].map(k => Math.abs(data[i+k] - expected)))
      max = Math.max(max, error)
      if (error > 1) aboveOne++
    }
    results.push({start, end, name, max, aboveOne, at45: data[4 * (192 * 256 + 192)]})
    if (name === 'bediz') assert(max <= 1, JSON.stringify(results.at(-1)))
  }
}
console.table(results)
