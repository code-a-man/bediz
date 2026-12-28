// Run from the repository root with a UTF-8 JSON array of language samples.
// This screen uses 8 warmups and 15 timed frames. Use rgba.mjs for the five-round gate.
// Each row has id, language, script, name, kind, font, text, rtl and missing.
// The optional reference module is an earlier Bediz build for pixel checks.
// Use one process per sample to avoid cross-face fallback and isolate failures.
import { readFileSync, appendFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const [input, output, reference, index] = process.argv.slice(2)
const samples = JSON.parse(readFileSync(input, 'utf8'))
const report = data => appendFileSync(output, JSON.stringify(data) + '\n')
const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const segmenter = new Intl.Segmenter('und', { granularity: 'grapheme' })

function labels(text) {
  const chars = Array.from(segmenter.segment(text), item => item.segment)
  if (!chars.length) throw Error('Empty sample')
  return Array.from({ length: 23 }, (_, i) =>
    Array.from({ length: 14 }, (_, j) => chars[(Math.floor((i * chars.length) / 23) + i + j) % chars.length]).join(''))
}

function draw(engine, text, rtl, index) {
  const ctx = engine.createCanvas(1080, 400).getContext('2d')
  ctx.font = '60px Sample'
  ctx.lineWidth = 10
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ff4057'
  ctx.fillStyle = '#fff'
  ctx.direction = rtl ? 'rtl' : 'ltr'
  const x = rtl ? 1032 : 48
  const t = performance.now()
  ctx.strokeText(text, x, 210)
  ctx.fillText(text, x, 210)
  const data = ctx.getImageData(0, 0, 1080, 400).data
  const elapsed = performance.now() - t
  if (index !== 0 && index !== 22) return { elapsed }
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  if (!bytes.some(v => v)) throw Error('Empty frame')
  return { elapsed, bytes, width: ctx.measureText(text).width }
}

function run(api, words, rtl) {
  const times = []
  const frames = []
  for (const [i, word] of words.entries()) {
    const frame = draw(api, word, rtl, i)
    if (frame.bytes) frames.push(frame)
    if (i >= 8) times.push(frame.elapsed)
  }
  return { ms: median(times), frames }
}

// Confirm screening results without sharing a heap between engines.
// Keep the original frame count, labels and warmup window in each process.
if (reference === '--verify') {
  const ids = process.argv.slice(5)
  if (!ids.length) throw Error('Supply at least one sample ID')
  for (const id of ids) {
    const n = samples.findIndex(row => row.id === id)
    if (n < 0) throw Error('Unknown sample ' + id)
    const runs = []
    const engines = ['bediz', '@napi-rs/canvas']
    for (let round = 0; round < 5; round++) {
      const pair = {}
      for (const engine of engines) {
        const child = spawnSync(process.execPath,
          [fileURLToPath(import.meta.url), input, output, '--engine', String(n), engine],
          { encoding: 'utf8', timeout: 30000 })
        if (child.status !== 0) throw Error(id + ' ' + engine + ' ' + (child.error || child.signal || child.stderr))
        const ms = Number(child.stdout)
        if (!(ms > 0 && Number.isFinite(ms))) throw Error('Invalid timing for ' + id)
        pair[engine] = ms
      }
      runs.push(pair)
      engines.reverse()
    }
    const ms = median(runs.map(r => r.bediz))
    const napi = median(runs.map(r => r['@napi-rs/canvas']))
    report({ id, ms, napi, ratio: ms / napi, runs })
    if (process.env.BEDIZ_CHECK_RATIO === '1' && ms > 1.10 * napi) process.exitCode = 1
  }
} else if (reference === '--engine') {
  const { font, rtl, text } = samples[Number(index)]
  const engine = process.argv[6]
  if (engine !== 'bediz' && engine !== '@napi-rs/canvas') throw Error('Unknown engine')
  const api = await import(engine)
  if (!api.GlobalFonts.registerFromPath(font, 'Sample')) throw Error('Registration failed ' + font)
  console.log(run(api, labels(text), rtl).ms)
} else if (index === undefined) {
  for (const [i, row] of samples.entries()) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), input, output, reference || '', String(i)],
      { encoding: 'utf8', timeout: 30000 })
    if (result.status !== 0) report({ id: row.id, error: result.signal || result.stderr.slice(-500) })
    if (i % 25 === 0) console.log(i + 1, samples.length, row.id)
  }
} else {
  const row = samples[Number(index)]
  const face = row.font
  const bediz = await import('bediz')
  const napi = await import('@napi-rs/canvas')
  const old = reference ? await import(pathToFileURL(resolve(reference))) : undefined
  for (const api of [bediz, napi, old].filter(Boolean)) {
    if (!api.GlobalFonts.registerFromPath(face, 'Sample')) throw Error('Registration failed ' + face)
  }
  const { id, rtl } = row
  try {
    const words = labels(row.text)
    const [a, b] = Number(index) % 2 ? [napi, bediz] : [bediz, napi]
    const first = run(a, words, rtl)
    const second = run(b, words, rtl)
    const [current, rival] = a === bediz ? [first, second] : [second, first]
    const changes = old ? [0, 22].map((n, k) => {
      const after = current.frames[k].bytes
      const before = draw(old, words[n], rtl, n).bytes
      let pixels = 0
      let ink = 0
      for (let i = 0; i < after.length; i += 4) {
        if (after[i+3] || before[i+3]) ink++
        if (after.readUInt32LE(i) !== before.readUInt32LE(i)) pixels++
      }
      return { pixels, ink }
    }) : undefined
    const same = changes?.map(change => change.pixels === 0)
    report({ id, ms: current.ms, napi: rival.ms, ratio: current.ms / rival.ms, same, changes,
      widths: current.frames.map((f, k) => [f.width, rival.frames[k].width]),
      changed: !current.frames[0].bytes.equals(current.frames[1].bytes), distinct: words[0] !== words[22],
      unique: new Set(words).size })
  } catch (e) { report({ id, error: String(e) }) }
}
