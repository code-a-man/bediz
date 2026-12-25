// Native CPU programs build the paths anew. Node is only the driver and pixel reference.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createCanvas } from '@napi-rs/canvas'
import { PNG } from 'pngjs'
import { draw } from '../draw.mjs'
import { resolve } from 'node:path'
import { prepareSeries, seriesError, waveError } from './series.mjs'

const root = process.cwd()
const wave = process.argv[2] === '--wave'
const errorFor = wave ? waveError : process.argv[2] === '--series' ? seriesError : null
const layer = process.argv[2]?.match(/^--layer=(base|backdrop|avatar|overlay)$/)?.[1]
const before = process.argv[errorFor || layer ? 3 : 2]
if (errorFor) prepareSeries(wave)
const scene = JSON.parse(readFileSync('out/scene.json'))
if (layer) {
  // Keep the same opaque base so edge errors can be compared in RGB.
  if (layer !== 'backdrop') scene.backdrop = scene.backdrop.slice(0, 1)
  if (layer !== 'avatar') scene.avatar = []
  if (layer !== 'overlay') scene.overlay = []
  const dir = 'out/layer-' + layer
  mkdirSync(dir + '/out', { recursive: true })
  process.chdir(dir)
  writeFileSync('out/scene.json', JSON.stringify(scene))
}
const shapes = [...scene.backdrop, ...scene.avatar, ...scene.overlay]
const ctx = createCanvas(960, 320).getContext('2d')
draw(ctx, shapes)
const reference = ctx.getImageData(0, 0, 960, 320).data
const commands = {
  bediz: ['.build/bediz-card', '--rebuild'],
  'tiny-skia': ['.build/target/release/cardbench', 'tiny-skia', '110'],
  'rust-skia': ['.build/target/release/cardbench', 'rust-skia', '110'],
}
if (before) commands.before = [before, '--rebuild']
for (const cmd of Object.values(commands)) cmd[0] = resolve(root,cmd[0])

function measure(engine) {
  const {status, stdout, stderr} = spawnSync('/usr/bin/time', ['-l', ...commands[engine]], {encoding:'utf8'})
  assert.equal(status, 0, stderr)
  const [,user,sys] = stderr.match(/([\d.]+) user\s+([\d.]+) sys/)
  const rss = Number(stderr.match(/(\d+)\s+maximum resident set size/)[1])/1048576
  let drawUs, pngUs
  if (engine === 'bediz' || engine === 'before') {
    const [,count,draw,png] = stdout.match(/(\d+) paths, 100 frames, draw (\d+) us, PNG (\d+) us/)
    assert.equal(Number(count), shapes.length)
    drawUs = Number(draw)
    pngUs = Number(png)
  } else {
    const samples = stdout.trim().split('\n').slice(10).map(line=>line.split(' ').map(Number))
    assert.equal(samples.length,100)
    drawUs = samples.reduce((sum,s)=>sum+s[0],0)/100000
    pngUs = samples.reduce((sum,s)=>sum+s[1],0)/100000
  }
  return {drawUs, pngUs, draws:Math.round(1e6/drawUs), fps:Math.round(1e6/(drawUs+pngUs)), cpu:+user + +sys, rss}
}

const names = Object.keys(commands)
const results = Object.fromEntries(names.map(name=>[name,[]]))
const images = {}
for (let i=0;i<names.length*2;i++) {
  for (const name of names) {
    results[name].push(measure(name))
    const png = readFileSync('out/'+(name==='before'?'bediz':name)+'.png')
    if (images[name]) assert(png.equals(images[name]),name+' unstable output')
    else images[name]=png
  }
  names.push(names.shift())
}
if (images.before) assert(images.before.equals(images.bediz),'Bediz output changed')
const summary = {}
for (const [name, samples] of Object.entries(results)) {
  const row = summary[name] = {}
  for (const key of Object.keys(samples[0])) {
    const values = samples.map(s=>s[key]).sort((a,b)=>a-b)
    row[key] = +((values.at(names.length-1)+values.at(names.length))/2).toFixed(2)
  }
  row.bytes = images[name].length
  const {data,width,height} = PNG.sync.read(images[name])
  assert.deepEqual([width,height],[960,320])
  let error=0, max=0, different=0
  for (let i=0;i<data.length;i+=4) {
    assert.equal(data[i+3],255)
    const d=[0,1,2].map(k=>Math.abs(data[i+k]-reference[i+k]))
    max=Math.max(max,...d)
    if (d.some(Boolean)) different++
    error+=d[0]+d[1]+d[2]
  }
  row.mae=+(error/(width*height*3)).toFixed(4)
  row.max=max
  row.different=different
  if (errorFor) {
    Object.assign(row,errorFor(data,scene))
    if (name==='bediz') assert(row.edgePixels>0 && row.edgeMax<=1.5)
  }
}
console.table(summary)
writeFileSync('out/raster-card.json', JSON.stringify({summary,results},null,2))
