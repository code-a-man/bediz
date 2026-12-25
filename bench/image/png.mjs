// Measure the same uncompressed opaque card through both public APIs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { PNG } from 'pngjs'

const engines = {bediz:'bediz', napi:'@napi-rs/canvas'}
if (process.env.BEDIZ_BEFORE) engines.before = process.env.BEDIZ_BEFORE
const masks = [8, 16, 32, 64, 128, 48, 240, 248]
const compressionLevel = Number(process.env.PNG_LEVEL ?? 1)
const file = 'out/node-bediz-profile-0.png'

function validate(bytes, filters, { width, height, data }) {
  assert.equal(bytes[24], 8)
  assert.equal(bytes[25], 6)
  assert.equal(bytes[28], 0)
  const decoded = PNG.sync.read(bytes)
  assert.equal(decoded.width, width)
  assert.equal(decoded.height, height)
  assert(decoded.data.equals(data))
  const chunks = []
  for (let i = 8; i < bytes.length;) {
    const n = bytes.readUInt32BE(i)
    if (bytes.toString('ascii', i+4, i+8) === 'IDAT') chunks.push(bytes.subarray(i+8, i+8+n))
    i += n+12
  }
  const rows = inflateSync(Buffer.concat(chunks))
  const pitch = width*4+1
  assert.equal(rows.length, pitch*height)
  const counts = [0, 0, 0, 0, 0]
  for (let y = 0; y < height; y++) {
    const tag = rows[y*pitch]
    assert(tag <= 4 && (filters & (8 << tag)))
    counts[tag]++
  }
  return counts
}

async function run(engine, filters) {
  const api = await import(engines[engine])
  const src = PNG.sync.read(readFileSync(file))
  const pixels = new api.ImageData(new Uint8ClampedArray(src.data), src.width, src.height)
  const samples = []
  let bytes
  for (let i = 0; i < 70; i++) {
    const t = process.hrtime.bigint()
    const c = api.createCanvas(src.width, src.height)
    c.getContext('2d').putImageData(pixels, 0, 0)
    bytes = c.encodeSync('png', { compressionLevel, filters })
    if (i >= 10) samples.push(Number(process.hrtime.bigint()-t)/1e6)
  }
  const cpu = process.cpuUsage()
  const rss = process.resourceUsage().maxRSS/1024
  samples.sort((a,b) => a-b)
  return { fps: 60000/samples.reduce((a,b) => a+b), p50: samples[29], p99: samples[59],
    size: bytes.length, cpu: (cpu.user+cpu.system)/1e6, rss, tags: validate(bytes, filters, src),
    digest: createHash('sha256').update(bytes).digest('hex') }
}

if (process.argv[2]) {
  console.log(JSON.stringify(await run(process.argv[2], Number(process.argv[3]))))
} else {
  const results = []
  for (const filters of masks) {
    const runs = []
    const order = Object.keys(engines)
    for (let i = 0; i < (engines.before ? 6 : 5); i++) {
      const row = {}
      for (const engine of order) {
        const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), engine, String(filters)], {encoding:'utf8'})
        if (child.status !== 0) throw Error(child.stderr)
        row[engine] = JSON.parse(child.stdout)
      }
      if (row.before) assert.equal(row.bediz.digest, row.before.digest)
      runs.push(row)
      order.push(order.shift())
    }
    const median = engine => {
      const values = runs.map(r => r[engine].fps).sort((a,b) => a-b)
      const mid = Math.floor(values.length/2)
      return (values[mid]+values.at(-mid-1))/2
    }
    const ratio = median('bediz')/median('napi')
    console.log(filters, Math.round(median('bediz')), Math.round(median('napi')), ratio.toFixed(2))
    results.push({filters, runs, ratio})
  }
  const output = engines.before ? 'out/png-compare-'+compressionLevel+'.json' : 'out/png-results.json'
  writeFileSync(output, JSON.stringify({file, compressionLevel, results}, null, 2))
}
