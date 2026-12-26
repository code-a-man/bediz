import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isDeepStrictEqual } from 'node:util'
import { PNG } from 'pngjs'
import { colors } from './colors.mjs'
import { graphics } from './graphics.mjs'
import { media } from './media.mjs'
import { objects } from './objects.mjs'
import { svg } from './svg.mjs'
import { text } from './text.mjs'

const require = createRequire(import.meta.url)
const reference = require('@napi-rs/canvas')
const bediz = require('bediz')
const environment = {
  reference: require('@napi-rs/canvas/package.json').version,
  local: require('../../../packages/bediz/package.json').version,
  node: process.version, platform: process.platform, arch: process.arch,
}
const cases = new Map()
function test(id, run, pixels = false) {
  if (cases.has(id)) throw new Error('Duplicate case ' + id)
  cases.set(id, { run, pixels })
}

function draw(id, paint, w = 32, h = 32, options) {
  test(id, async api => {
    const ctx = api.createCanvas(w, h).getContext('2d', options)
    await paint(ctx, api)
    return PNG.sync.read(ctx.canvas.encodeSync('png'))
  }, true)
}

// Preserve byte-level differences, but measure visibility in premultiplied RGBA.
function comparePixels(a, b) {
  if (a.width !== b.width || a.height !== b.height) {
    return { status: 'dimensions', reference: [a.width, a.height], bediz: [b.width, b.height] }
  }
  let changed = 0, visible = 0, large = 0, peak = 0, total = 0, inkA = 0, inkB = 0, sample
  const count = a.width * a.height
  for (let i = 0; i < 4 * count; i += 4) {
    const left = a.data.subarray(i, i + 4)
    const right = b.data.subarray(i, i + 4)
    if (left[3]) inkA++
    if (right[3]) inkB++
    if (left.equals(right)) continue
    changed++
    let delta = Math.abs(left[3] - right[3])
    for (let j = 0; j < 3; j++) {
      delta = Math.max(delta, Math.abs(Math.round(left[j] * left[3] / 255) - Math.round(right[j] * right[3] / 255)))
    }
    if (delta > 0) visible++
    if (delta >= 16) large++
    total += delta
    if (!sample || delta > peak) {
      peak = delta
      sample = { x: (i / 4) % a.width, y: Math.floor(i / 4 / a.width), reference: [...left], bediz: [...right] }
    }
  }
  let status = 'match'
  if (changed) status = !visible ? 'raw' : peak <= 1 ? 'unit' : 'pixels'
  if (!inkB && inkA) status = 'blank'
  return { status, count, changed, visible, large, peak, mean: +(total / count).toFixed(4), inkA, inkB, sample }
}

async function observe(run, api) {
  try { return { value: await run(api) } }
  catch (e) { return { error: e.name, message: e.message } }
}

for (const suite of [colors, svg, graphics, objects, media, text]) suite({ test, draw, reference })
const filter = process.argv.find(arg => arg.startsWith('--case='))?.slice(7)
const results = []
for (const [id, { run, pixels }] of cases) {
  if (filter && !id.startsWith(filter)) continue
  const a = await observe(run, reference)
  const b = await observe(run, bediz)
  let comparison
  if (a.error || b.error) {
    comparison = { status: a.error ? 'reference-error' : 'bediz-error', reference: a.error ? a : 'ok', bediz: b.error ? b : 'ok' }
  } else if (pixels) {
    comparison = comparePixels(a.value, b.value)
  } else {
    comparison = isDeepStrictEqual(a.value, b.value) ? { status: 'match' } :
      { status: 'value', reference: a.value, bediz: b.value }
  }
  results.push({ id, ...comparison })
}
if (!results.length) throw new Error('No cases matched ' + filter)
function counts(rows) {
  const totals = {}
  for (const { status } of rows) totals[status] = (totals[status] ?? 0) + 1
  return totals
}
const summary = counts(results)
const groups = Object.fromEntries(Object.entries(Object.groupBy(results, r => r.id.split('/')[0]))
  .map(([name, rows]) => [name, { total: rows.length, ...counts(rows) }]))
mkdirSync('out', { recursive: true })
const output = 'out/compatibility-deep' + (filter ? '-subset' : '') + '.json'
writeFileSync(output, JSON.stringify({ environment, summary, groups, results }, null, 2) + '\n')
console.log(environment, results.length, summary, output)
if (summary['reference-error'] || (process.argv.includes('--strict') && summary.match !== results.length)) {
  process.exitCode = 1
}
