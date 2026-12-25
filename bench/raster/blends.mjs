import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const engine = process.argv[2] === '--reference' ? process.argv[4] : undefined
const api = await import(engine === 'before' ? process.env.BEDIZ_BEFORE :
  engine === 'bediz' ? 'bediz' : '@napi-rs/canvas')
const { createCanvas, ImageData } = api

const modes = ['source-over', 'source-in', 'source-out', 'source-atop', 'destination-over',
  'destination-in', 'destination-out', 'destination-atop', 'copy', 'xor', 'lighter', 'multiply', 'screen',
  'clear', 'darken', 'lighten', 'difference', 'exclusion', 'overlay', 'hard-light',
  'soft-light', 'color-dodge', 'color-burn', 'hue', 'saturation', 'color', 'luminosity']
const tiny = '.build/tiny-check/target/release/examples/tiny-blends'
const artistic = ['darken', 'lighten', 'difference', 'exclusion', 'overlay', 'hard-light']
const solid = process.argv.includes('--solid')
const withFloat = solid || process.argv.includes('--float')
const withTiny = process.argv.includes('--tiny')
assert(!(withFloat && withTiny), 'Run --tiny separately from the Node float comparisons')
const floatModes = modes.slice(modes.indexOf('soft-light'))
const binary = '.build/blends'
function layers(w, h, opaque = false) {
  let seed = 51
  const byte = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24)
  const fg = new ImageData(w, h)
  const bg = new ImageData(w, h)
  for (let i = 0; i < w*h; i++) {
    const s = i%256, d = (i>>8)%256
    fg.data.set(opaque ? [s, 255-s, byte(), 255] : [byte(), byte(), byte(), s], i*4)
    bg.data.set(opaque ? [d, byte(), 255-d, 255] : [byte(), byte(), byte(), d], i*4)
  }
  writeFileSync('.build/blend-fg.rgba', fg.data)
  writeFileSync('.build/blend-bg.rgba', bg.data)
  return { fg, bg }
}

function compare(opaque) {
  const { fg, bg } = layers(256, 256, opaque)
  const src = createCanvas(256, 256)
  src.getContext('2d').putImageData(fg, 0, 0)
  const ctx = createCanvas(256, 256).getContext('2d')
  const bytes = execFileSync(binary, { maxBuffer: 16*1024*1024 })
  const size = 256*256*4
  assert.equal(bytes.length, size*modes.length)
  for (const [i, mode] of modes.entries()) {
    ctx.putImageData(bg, 0, 0)
    ctx.globalCompositeOperation = mode
    assert.equal(ctx.globalCompositeOperation, mode)
    ctx.drawImage(src, 0, 0)
    const expected = ctx.getImageData(0, 0, 256, 256).data
    const actual = bytes.subarray(i*size, (i+1)*size)
    const diff = differences(actual, expected)
    console.log(opaque ? 'opaque' : 'alpha', mode, diff)
    if (withTiny && artistic.includes(mode)) {
      const pixels = execFileSync(tiny, [mode, '--once'])
      console.log('tiny-skia', opaque ? 'opaque' : 'alpha', mode, differences(pixels, expected))
    }
    assert.equal(diff.alpha, 0, mode)
    assert(diff.rgb <= 1, mode)
    if (process.arch === 'arm64' && i < modes.indexOf('soft-light')) assert.equal(diff.different, 0, mode)
  }
}

function differences(actual, expected) {
  assert.equal(actual.length, expected.length)
  let alpha = 0, rgb = 0, different = 0, maxStraight = 0, premul = 0
  for (let j = 0; j < actual.length; j += 4) {
    const a = actual[j+3], b = expected[j+3]
    alpha = Math.max(alpha, Math.abs(a-b))
    let diff = a !== b, changed = false
    for (let k = j; k < j+3; k++) {
      const delta = Math.abs(Math.round(actual[k]*a/255) - Math.round(expected[k]*b/255))
      if (delta) changed = true
      rgb = Math.max(rgb, delta)
      maxStraight = Math.max(maxStraight, Math.abs(actual[k]-expected[k]))
      if (actual[k] !== expected[k]) diff = true
    }
    if (changed) premul++
    if (diff) different++
  }
  return { different, alpha, rgb, maxStraight, ...(solid ? { premul } : {}) }
}

async function checkSolid() {
  const current = await import('bediz')
  const before = process.env.BEDIZ_BEFORE && await import(process.env.BEDIZ_BEFORE)
  // Fractional paint alpha exposes different rounding at half-byte ties.
  const alphaGrid = (lib, mode) => {
    const ctx = lib.createCanvas(256,256).getContext('2d')
    const input = ctx.createImageData(256,256)
    for (let i = 0; i < 65536; i++) input.data[4*i+3] = i%256
    ctx.putImageData(input,0,0)
    ctx.globalCompositeOperation = mode
    ctx.globalAlpha = 0.5
    for (let y = 0; y < 256; y++) {
      ctx.fillStyle = '#333399'+y.toString(16).padStart(2,'0')
      ctx.fillRect(0,y,256,1)
    }
    return ctx.getImageData(0,0,256,256).data
  }
  for (const mode of floatModes) {
    const diff = differences(alphaGrid(current,mode),alphaGrid(api,mode))
    assert.equal(diff.alpha,0,mode)
  }
  const w = 257, h = 256
  let seed = 134
  const bg = new Uint8ClampedArray(w*h*4).map(() => (seed = (Math.imul(1664525,seed)+1013904223)>>>0)>>>24)
  for (let i = 0; i < w*h; i++) bg[4*i+3] = Math.floor(i/w)
  for (const opacity of [1, 0.5, 0.193]) {
    for (const mode of floatModes) {
      const paint = lib => {
        const ctx = lib.createCanvas(w,h).getContext('2d')
        ctx.putImageData(new lib.ImageData(bg,w,h),0,0)
        ctx.globalAlpha = opacity
        ctx.globalCompositeOperation = mode
        ctx.fillStyle = '#da8431bf'
        ctx.fillRect(0,0,w,h)
        return ctx.getImageData(0,0,w,h).data
      }
      const ref = paint(api)
      const diff = differences(paint(current),ref)
      assert.equal(diff.alpha,0,mode)
      assert(diff.rgb <= 1,mode)
      console.log(JSON.stringify({mode, opacity, diff, before:before ? differences(paint(before),ref) : undefined}))
    }
  }
}

function reference(mode) {
  const read = name => new ImageData(new Uint8ClampedArray(readFileSync('.build/blend-'+name+'.rgba')), 960, 320)
  const src = solid ? null : createCanvas(960, 320)
  src?.getContext('2d').putImageData(read('fg'), 0, 0)
  const draw = ctx => solid ? ctx.fillRect(0, 0, 960, 320) : ctx.drawImage(src, 0, 0)
  const bg = read('bg')
  if (withFloat) {
    // Bediz replays the recorded commands on readback. Warm up on a separate canvas.
    const warmup = createCanvas(960, 320).getContext('2d')
    warmup.putImageData(bg, 0, 0)
    warmup.globalCompositeOperation = mode
    if (solid) warmup.fillStyle = '#da8431bf'
    for (let i = 0; i < 5; i++) draw(warmup)
    warmup.getImageData(480, 160, 1, 1)
  }
  const ctx = createCanvas(960, 320).getContext('2d')
  ctx.putImageData(bg, 0, 0)
  if (mode === 'mask') {
    ctx.rect(64.5, 0, 831, 320)
    ctx.clip()
  } else ctx.globalCompositeOperation = mode
  if (solid) ctx.fillStyle = '#da8431bf'
  const warm = withFloat ? 0 : 25, frames = withFloat ? 60 : 500
  let start
  for (let i = 0; i < warm+frames; i++) {
    if (i === warm) start = process.hrtime.bigint()
    draw(ctx)
  }
  if (withFloat) {
    const pixels = Buffer.from(ctx.getImageData(0, 0, 960, 320).data)
    const elapsed = Number(process.hrtime.bigint()-start)
    console.log(Math.floor(frames*1e9/elapsed), pixels.readUInt32BE((160*960+480)*4))
    process.stdout.write(pixels)
    return
  }
  const last = ctx.getImageData(480, 160, 1, 1)
  const elapsed = Number(process.hrtime.bigint()-start)
  console.log(Math.floor(frames*1e9/elapsed), Buffer.from(last.data).readUInt32BE())
  process.stdout.write(Buffer.from(ctx.getImageData(0, 0, 960, 320).data))
}

function measure(engine, mode) {
  const argv = withFloat || engine === 'napi'
    ? [process.execPath, fileURLToPath(import.meta.url), '--reference', mode, engine, ...(withFloat ? [solid ? '--solid' : '--float'] : [])]
    : [engine === 'tiny' ? tiny : binary, mode]
  const mac = process.platform === 'darwin'
  const timer = mac ? ['-l'] : ['-f', '%U user %S sys %M rss']
  const result = spawnSync('/usr/bin/time', [...timer, ...argv], { maxBuffer: 2*1024*1024 })
  if (result.error) throw result.error
  const report = result.stderr.toString()
  assert.equal(result.status, 0, report)
  const end = result.stdout.indexOf(10)
  const [fps, last] = result.stdout.subarray(0, end).toString().split(' ').map(Number)
  const data = result.stdout.subarray(end+1)
  assert.equal(data.length, 960*320*4)
  assert.equal(last, data.readUInt32BE((160*960+480)*4))
  const [, user, sys] = report.match(/([\d.]+) user\s+([\d.]+) sys/)
  const rss = Number(report.match(/(\d+)\s+(?:maximum resident set size|rss)/)[1])
  return { data, stats: { fps, cpuSeconds: +user + +sys, rssMiB: rss / (mac ? 1048576 : 1024) } }
}

function benchmark() {
  layers(960, 320)
  const engines = withTiny ? ['bediz', 'napi', 'tiny'] : ['bediz', 'napi']
  if (withFloat && process.env.BEDIZ_BEFORE) engines.push('before')
  const cases = withFloat ? floatModes : withTiny ? artistic : ['source-over', 'mask', 'multiply', 'screen', 'copy', 'source-in', 'xor']
  for (const mode of cases) {
    const rows = []
    for (let i = 0; i < 5; i++) {
      const run = {}
      for (let j = 0; j < engines.length; j++) {
        const name = engines[(i+j)%engines.length]
        run[name] = measure(name, mode)
      }
      const diff = differences(run.bediz.data, run.napi.data)
      if (withFloat) {
        assert.equal(diff.alpha, 0, mode)
        if (solid) assert(diff.rgb <= 2, mode)
        else if (run.before) assert(run.bediz.data.equals(run.before.data), mode)
      } else if (process.arch === 'arm64') assert.equal(diff.different, 0, mode)
      const bediz = run.bediz.stats, napi = run.napi.stats
      const row = { mode, round: i+1, bediz, napi, ratio: bediz.fps/napi.fps, diff }
      if (run.before) {
        row.before = run.before.stats
        row.beforeDiff = differences(run.before.data, run.napi.data)
      }
      if (withTiny) {
        row.tiny = run.tiny.stats
        row.tinyDiff = differences(run.tiny.data, run.napi.data)
      }
      rows.push(row)
      console.log(JSON.stringify(row))
    }
    const median = fn => rows.map(fn).sort((a,b) => a-b)[2]
    console.log(mode, 'Bediz', median(r => r.bediz.fps), 'napi-rs', median(r => r.napi.fps),
      'paired ratio', median(r => r.ratio).toFixed(2),
      ...(withTiny ? ['tiny-skia', median(r => r.tiny.fps)] : []))
  }
}

if (process.argv[2] === '--reference') reference(process.argv[3])
else {
  compare(false)
  compare(true)
  if (solid) await checkSolid()
  if (withFloat || process.argv.includes('--bench')) benchmark()
}
