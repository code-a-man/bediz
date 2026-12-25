// Run the same changing label in isolated processes and rotate engine order.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

async function sample(engine) {
  const { createCanvas, GlobalFonts } = await import(engine)
  assert(GlobalFonts.registerFromPath('others/napi-rs-canvas/__test__/fonts/ScienceGothic-VariableFont.ttf', 'GothicT'))
  const widths = [], images = []
  let start, cpu, bytes = 0
  for (let i = -40; i < 400; i++) {
    if (!i) {
      cpu = process.cpuUsage()
      start = performance.now()
    }
    const canvas = createCanvas(384, 72)
    const ctx = canvas.getContext('2d')
    ctx.font = '40px GothicT'
    ctx.fontVariationSettings = '"wght" ' + [100, 400, 700, 900][i & 3]
    const text = 'Hamburg ' + Math.floor((i + 40) / 4) % 10
    const width = ctx.measureText(text).width
    ctx.fillText(text, (384 - width) / 2, 50)
    const png = canvas.encodeSync('png', { compressionLevel: 1, filters: 8 })
    if (i < 0) {
      widths.push(width)
      images.push(png.toString('base64'))
    } else bytes += png.length
  }
  const ms = performance.now() - start
  const usage = process.cpuUsage(cpu)
  return { fps: Math.round(400000 / ms), cpu: (usage.user + usage.system) / 1e6,
    rss: process.resourceUsage().maxRSS / 1024, bytes: bytes / 400, widths, images }
}

if (process.argv[2]) {
  console.log(JSON.stringify(await sample(process.argv[2])))
} else {
  const engines = ['bediz', '@napi-rs/canvas']
  const runs = {}
  for (let round = 0; round < 6; round++) {
    for (const engine of engines) {
      const data = execFileSync(process.execPath, [fileURLToPath(import.meta.url), engine], { maxBuffer: 2 ** 20 })
      const run = JSON.parse(data)
      const list = runs[engine] ??= []
      if (list.length) assert.deepEqual(run.images, list[0].images)
      list.push(run)
    }
    engines.reverse()
  }
  for (const engine of engines) {
    const rows = runs[engine]
    const medians = {}
    for (const key of ['fps', 'cpu', 'rss', 'bytes']) {
      const sorted = rows.map(row => row[key]).sort((a, b) => a - b)
      medians[key] = (sorted[2] + sorted[3]) / 2
    }
    console.log(engine, medians)
  }
  const [a, b] = engines.map(e => runs[e][0])
  let delta = 0
  for (let i = 0; i < a.images.length; i++) {
    const [x, y] = [a, b].map(r => PNG.sync.read(Buffer.from(r.images[i], 'base64')).data)
    for (let j = 3; j < x.length; j += 4) delta += Math.abs(x[j] - y[j])
  }
  console.log('max width difference', Math.max(...a.widths.map((w, i) => Math.abs(w - b.widths[i]))),
    'alpha MAE', delta / (384 * 72 * a.images.length))
}
