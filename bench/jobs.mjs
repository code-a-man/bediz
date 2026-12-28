// End-to-end Node jobs. Each child loads one engine and handles one request at a time.
import { createHash } from 'node:crypto'
import { unique } from './unique.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { diff, rgbError } from './diff.mjs'
import { order, packages, pngSync } from './engines.mjs'

const jobs = ['report', 'watermark', 'thumbnail']
const [, , arg, job, childFormat] = process.argv
const engine = Object.hasOwn(packages, arg) ? arg : undefined
const format = (engine ? childFormat : arg) ?? 'png'
assert(['png', 'jpeg', 'webp', 'avif'].includes(format), 'Usage: node bench/jobs.mjs [png|jpeg|webp|avif]')
const engines = Object.keys(packages).filter(id => id !== 'canvas' || format === 'png' || format === 'jpeg')
const quality = 85
const avif = { quality, chromaSubsampling: 0, speed: 8, threads: 1 }
const font = 'assets/SpaceGrotesk-Bold.ttf'
const options = { compressionLevel: 6, filters: 248 }
const series = Array.from({ length: 2 }, (_, line) => Array.from({ length: 168 }, (_, hour) =>
  377 + 76 * line - 0.8 * hour - 58 * Math.sin(hour * Math.PI / 12) - 19 * Math.cos(hour * 1.7 + line)))

function report(ctx, frame) {
  ctx.fillStyle = '#101117'
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 44px Report'
  ctx.fillText('Requests per minute', 64, 84)
  ctx.font = 'bold 22px Report'
  ctx.fillStyle = '#b1b6c7'
  for (const [i, day] of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].entries()) {
    ctx.fillText(day, 115 + i * 144, 572)
  }
  for (let i = 0; i <= 4; i++) {
    ctx.fillText(String(400 - i * 100), 52, 136 + i * 100)
    ctx.fillRect(115, 128 + i * 100, 1002, 1)
  }
  for (const [i, points] of series.entries()) {
    ctx.strokeStyle = ctx.fillStyle = i ? '#6ad6de' : '#ff5268'
    ctx.fillText(i ? 'Previous week' : 'This week', 780 + i * 175, 80)
    ctx.beginPath()
    ctx.moveTo(115, points[frame])
    for (let j = 1; j < points.length; j++) ctx.lineTo(115 + j * 6, points[(frame + j) % points.length])
    ctx.lineWidth = 3
    ctx.stroke()
  }
}

async function renderer(engine) {
  const api = await import(packages[engine])
  if (api.GlobalFonts) assert.ok(api.GlobalFonts.registerFromPath(font, 'Report'))
  else api.registerFont(font, { family: 'Report', weight: 'bold' })
  return async (job, source, frame) => {
    const [width, height] = job === 'thumbnail' ? [400, 210] : [1200, 630]
    const canvas = api.createCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (job === 'report') report(ctx, frame)
    else ctx.drawImage(await api.loadImage(source), 0, 0, width, height)
    if (job === 'watermark') {
      ctx.globalAlpha = 0.55
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 36px Report'
      ctx.fillText('PREVIEW', 980, 588)
    }
    if (format === 'png') return pngSync(canvas, options)
    if (engine === 'canvas') return canvas.toBuffer('image/jpeg', { quality: quality / 100 })
    return canvas.encodeSync(format, format === 'avif' ? avif : quality)
  }
}

async function measure(engine, job) {
  const render = await renderer(engine)
  const inputs = job === 'report' ? [] : Array.from({length: 35}, (_, i) => readFileSync(`out/input-${i}.png`))
  let output
  for (let i = 0; i < 5; i++) output = await render(job, inputs[i], i)
  const times = [], outputs = []
  const cpu = process.cpuUsage()
  const start = performance.now()
  for (let i = 0; i < 30; i++) {
    const before = performance.now()
    output = await render(job, inputs[i + 5], i + 5)
    times.push(performance.now() - before)
    outputs.push(output)
  }
  const ms = performance.now() - start
  const { user, system } = process.cpuUsage(cpu)
  const peakMiB = process.resourceUsage().maxRSS / 1024
  unique(outputs, 30)
  times.sort((a, b) => a - b)
  writeFileSync(`out/${job}-${engine}.${format}`, output)
  return { fps: 30000 / ms, p50ms: (times[14] + times[15]) / 2, cpuMs: (user + system) / 1000, peakMiB, bytes: outputs.reduce((sum, p) => sum + p.length, 0) / outputs.length }
}

if (engine) {
  assert(jobs.includes(job) && engines.includes(engine), 'Unsupported job or output format')
  console.log(JSON.stringify(await measure(engine, job)))
} else {
  mkdirSync('out', { recursive: true })
  const napi = await import(packages.napi)
  if (format === 'png') {
    const render = await renderer('napi')
    const inputs = new Set()
    for (let i = 0; i < 35; i++) {
      const png = await render('report', undefined, i)
      inputs.add(createHash('sha256').update(PNG.sync.read(png).data).digest('hex'))
      writeFileSync(`out/input-${i}.png`, png)
      if (i === 34) writeFileSync('out/source.png', png)
    }
    assert.equal(inputs.size, 35)
  } else {
    // Use the same PNG source and lossless references across formats.
    const inputs = ['source', ...jobs.flatMap(job => engines.map(id => job + '-' + id))]
    assert(inputs.every(name => existsSync(`out/${name}.png`)), 'Run node bench/jobs.mjs first')
  }
  const results = {}
  for (const job of jobs) {
    const runs = []
    for (let round = 0; round < 5; round++) {
      const row = {}
      for (const id of order(engines, round)) {
        row[id] = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), id, job, format]))
      }
      runs.push(row)
    }
    const summary = {}
    for (const id of engines) {
      const name = `${job}-${id}`
      const src = PNG.sync.read(readFileSync(`out/${name}.png`))
      const { width, height, data } = src
      assert.deepEqual([width, height], job === 'thumbnail' ? [400, 210] : [1200, 630])
      assert.ok(data.every((v, i) => i % 4 !== 3 || v === 255))
      if (job === 'watermark') assert.ok(diff(name, 'source').changed > 0)
      const pixels = format === 'png'
        ? diff(name, job + '-bediz')
        : await rgbError(napi, readFileSync(`out/${name}.${format}`), src)
      assert.ok(pixels.mae < 5, name)
      const median = key => runs.map(run => run[id][key]).sort((a, b) => a - b)[2]
      summary[id] = { ...Object.fromEntries(Object.keys(runs[0][id]).map(key => [key, median(key)])), pixels }
    }
    results[job] = { summary, runs }
    console.log(job, summary)
  }
  const file = format === 'png' ? 'jobs' : 'jobs-' + format
  const config = format === 'avif' ? avif : { quality }
  const report = format === 'png' ? results : { format, ...config, results }
  writeFileSync(`out/${file}.json`, JSON.stringify(report, null, 2) + '\n')
}
