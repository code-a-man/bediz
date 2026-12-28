// Compare native Bediz with napi-rs, or three Node packages with --node or --async.
// Each process handles exactly one request at a time. Neither process is pinned.
import { unique } from './unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { order, packages, pngSync } from './engines.mjs'
import { diff } from './diff.mjs'

const scene = JSON.parse(readFileSync('out/scene.json'))
const modes = { rgba: { compressionLevel: 6, filters: 248 }, fast: { compressionLevel: 1, filters: 8 } }

const asyncMode = process.argv.includes('--async')
const large = process.argv.includes('--avatar512')
const node = large || asyncMode || process.argv.includes('--node')
const variant = large ? '512-' : ''
const tag = variant + (asyncMode ? 'async-' : node ? 'node-' : '')
async function reference(mode, engine) {
  // Keep one drawing function. The card adapter handles registration and encoding.
  const specifier = packages[engine]
  const card = new URL('./card.mjs', import.meta.url).href
  const hooks = registerHooks({
    resolve(name, context, next) {
      return next(name === '@napi-rs/canvas' && context.parentURL === card ? specifier : name, context)
    },
  })
  const { paint, levelCard } = await import('./card.mjs')
  hooks.deregister()
  const { createCanvas, loadImage } = await import(specifier)
  const varied = node && !large
  const profiles = varied ? JSON.parse(readFileSync('out/profiles.json')) : scene.profiles
  const avatars = varied ? profiles.map((_,i) => readFileSync('out/avatar-' + i + '.png'))
    : [readFileSync(large ? 'out/avatar-512.png' : 'out/avatar.png')]
  const outputs = []
  const now = process.hrtime.bigint
  const samples = []
  let start
  for (let i = 0; i < 310; i++) {
    const t = now()
    if (i === 10) start = t
    const profile = profiles[i % profiles.length]
    const bytes = avatars[i % avatars.length]
    let png
    if (asyncMode) png = await levelCard(profile, bytes, modes[mode])
    else {
      const c = createCanvas(960, 320)
      paint(c.getContext('2d'), profile, await loadImage(bytes))
      png = pngSync(c, modes[mode])
    }
    const end = now()
    if (i < 10) writeFileSync('out/' + tag + engine + '-profile-' + i + '.png', png)
    else {
      samples.push(Number(end - t))
      outputs.push(png)
    }
  }
  const elapsed = Number(now() - start)
  if (varied) {
    unique(outputs, 300)
    console.log('Mean bytes ' + outputs.reduce((n,p) => n+p.length,0)/outputs.length)
  }
  if (node && !asyncMode) {
    const asyncPng = await levelCard(profiles[0], avatars[0], modes[mode])
    assert.deepEqual(PNG.sync.read(asyncPng).data, PNG.sync.read(readFileSync('out/' + tag + engine + '-profile-0.png')).data)
    const fox = await levelCard(scene.profiles[0], undefined, modes[mode])
    assert.equal(PNG.sync.read(fox).width, 960)
    writeFileSync('out/' + tag + engine + '-fox.png', fox)
  }
  samples.sort((a, b) => a - b)
  console.log('300 frames, p50 ' + Math.floor(samples[149]/1000) + ' us, p99 ' +
    Math.floor(samples[296]/1000) + ' us, ' + Math.floor(300e9/elapsed) + ' frames/s')
}

function run(engine, mode) {
  const argv = node || engine === 'napi'
    ? [process.execPath, fileURLToPath(import.meta.url), '--reference', mode, engine, ...(node ? [asyncMode ? '--async' : '--node'] : []), ...(large ? ['--avatar512'] : [])]
    : ['.build/profile', '--' + mode, ...(engine === 'uncached' ? ['--no-cache'] : [])]
  const mac = process.platform === 'darwin'
  const timer = mac ? ['-l'] : ['-f', '%U user %S sys %M rss']
  const result = spawnSync('/usr/bin/time', [...timer, ...argv], { encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(result.stderr)
  const [, p50, p99, fps] = result.stdout.match(/p50 (\d+) us, p99 (\d+) us, (\d+) frames\/s/)
  const [, user, sys] = result.stderr.match(/([\d.]+) user\s+([\d.]+) sys/)
  const rss = Number(result.stderr.match(/(\d+)\s+(?:maximum resident set size|rss)/)[1])
  const phases = result.stdout.match(/text (\d+) us, PNG (\d+) us/)
  const stats = { fps: +fps, p50: +p50, p99: +p99, cpuSeconds: +user + +sys, rss: rss * (mac ? 1 : 1024) }
  if (phases) Object.assign(stats, { drawUs: +phases[1], pngUs: +phases[2] })
  if (node && !large) stats.bytes = Number(result.stdout.match(/Mean bytes ([\d.]+)/)[1])
  return stats
}

function compare() {
  assert.equal(scene.profiles.length, 10)
  const results = []
  const pixels = new Map()
  for (const mode of Object.keys(modes)) {
    for (let round = 0; round < 5; round++) {
      const engines = node ? order(Object.keys(packages), round) : ['uncached', 'bediz', 'napi']
      if (!node && round % 2) engines.reverse()
      const row = { mode, round: round + 1 }
      for (const engine of engines) {
        const stats = run(engine, mode)
        const prefix = tag + (engine === 'uncached' ? 'bediz' : engine)
        const sizes = []
        for (let i = 0; i < 10; i++) {
          const bytes = readFileSync('out/' + prefix + '-profile-' + i + '.png')
          if (node && !large && !asyncMode && round === 0 && i === 0) {
            writeFileSync(`out/profile-png${modes[mode].compressionLevel}-${engine}.png`, bytes)
          }
          assert.equal(bytes[24], 8)
          assert.equal(bytes[25], 6)
          const { width, height, data } = PNG.sync.read(bytes)
          assert.equal(width, 960)
          assert.equal(height, 320)
          if (asyncMode && round === 0) {
            const sync = PNG.sync.read(readFileSync('out/' + variant + 'node-' + engine + '-profile-' + i + '.png'))
            assert(data.equals(sync.data), engine + ' sync and async pixels differ')
          }
          const key = prefix + i
          if (pixels.has(key)) assert(data.equals(pixels.get(key)), key + ' pixels changed')
          else pixels.set(key, data)
          sizes.push(bytes.length)
        }
        row[engine] = { ...stats, sizes }
        console.log(mode, round + 1, engine, stats.fps, 'frames/s')
      }
      row.ratio = row.bediz.fps / row.napi.fps
      if (node) row.canvasRatio = row.bediz.fps / row.canvas.fps
      results.push(row)
    }
  }
  const differences = scene.profiles.map((_, i) => diff(tag + 'bediz-profile-' + i, tag + 'napi-profile-' + i))
  const canvasDifferences = node ? scene.profiles.map((_, i) => diff(tag + 'bediz-profile-' + i, tag + 'canvas-profile-' + i)) : undefined
  writeFileSync('out/' + tag + 'profile-results.json', JSON.stringify({ modes, results, differences, canvasDifferences }, null, 2))
}

if (process.argv[2] === '--reference') await reference(process.argv[3], process.argv[4] ?? 'napi')
else compare()
