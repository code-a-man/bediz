// Use the native chart geometry, but force each Canvas job to finish in Node.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { prepareSeries, seriesError, waveError } from './series.mjs'

const long = process.argv[2] === '--long'
const sceneArg = process.argv[long ? 3 : 2]
const wave = sceneArg === '--wave'
const landscape = sceneArg === '--landscape'
const flags = long ? ['--long'] : []
if (wave || landscape) flags.push(sceneArg)
const args = process.argv.slice(2 + flags.length)
const dir = landscape ? 'out/layer-backdrop/' : wave ? 'out/wave/' : 'out/series/'
const fixture = landscape ? 'out/scene.json' : dir+'out/scene.json'
const prefix = long ? dir+'long-' : dir
// Keep the same final frame of the 12-frame transform and paint cycle.
const warmup = long ? 70 : 10
const frames = long ? 600 : 60
const script = fileURLToPath(import.meta.url)
const modules = { bediz: 'bediz', napi: '@napi-rs/canvas' }
const png = mode => mode === 'png' || mode === 'vary-png'
if (args[0] === '--run') {
  const { Path2D, createCanvas } = await import(args[1])
  const scene = JSON.parse(readFileSync(fixture))
  const layers = landscape ? scene.backdrop.slice(1) : scene.overlay
  const colors = layers.map(shape => '#'+shape.color.toString(16).padStart(6,'0'))
  const base = '#'+scene.backdrop[0].color.toString(16).padStart(6,'0')
  function path({rings}) {
    const p = new Path2D()
    for (const ring of rings) {
      p.moveTo(ring[0],ring[1])
      for (let i=2; i<ring.length; i+=2) p.lineTo(ring[i],ring[i+1])
      p.closePath()
    }
    return p
  }
  const mode = args[2]
  const vary = mode.startsWith('vary')
  const cached = mode === 'reuse' || vary ? layers.map(path) : undefined
  let start, bytes
  for (let i=0; i<warmup+frames; i++) {
    if (i === warmup) start = performance.now()
    const c = createCanvas(960,320)
    const ctx = c.getContext('2d')
    ctx.fillStyle=vary && i%2 ? '#182c34' : base
    ctx.fillRect(0,0,960,320)
    if (vary) ctx.translate((i%4)*0.25,i%2)
    for (let j=0; j<layers.length; j++) {
      ctx.fillStyle=vary && i%3 && j===0 ? '#e084489a' : colors[j]
      ctx.fill(cached?.[j] ?? path(layers[j]))
    }
    bytes = png(mode) ? c.encodeSync('png',{compressionLevel:1,filters:8}) : c.data()
  }
  const fps=frames*1000/(performance.now()-start)
  const {userCPUTime,systemCPUTime,maxRSS}=process.resourceUsage()
  writeFileSync(prefix+args[3]+'-'+mode+'.bin',bytes)
  console.log(JSON.stringify({fps:Math.round(fps),cpu:(userCPUTime+systemCPUTime)/1e6,rss:maxRSS/1024,bytes:bytes.length}))
} else {
  if (args[0]) modules.before = resolve(args[0])
  const root = process.cwd()
  if (landscape) mkdirSync(dir,{recursive:true})
  else prepareSeries(wave)
  process.chdir(root)
  const scene = JSON.parse(readFileSync(fixture))
  const engines=Object.keys(modules), results={}, summary={}, pixels={}, varied={}
  for (const mode of ['fresh','reuse','png','vary','vary-png']) {
    const reference=mode.startsWith('vary') ? varied : pixels
    const runs=results[mode]=[]
    for (let i=0; i<engines.length*2; i++) {
      const row={}
      for (const name of engines) {
        const child=spawnSync(process.execPath,[script,...flags,'--run',modules[name],mode,name],{encoding:'utf8'})
        assert.equal(child.status,0,child.stderr)
        row[name]=JSON.parse(child.stdout)
        const bytes=readFileSync(prefix+name+'-'+mode+'.bin')
        const data=png(mode) ? PNG.sync.read(bytes).data : bytes
        assert.equal(data.length,960*320*4)
        reference[name] ??= data
        assert(data.equals(reference[name]),name+' unstable output')
      }
      runs.push(row)
      engines.push(engines.shift())
    }
    for (const name of engines) {
      const med=key=>{
        const a=runs.map(r=>r[name][key]).sort((a,b)=>a-b)
        return (a[engines.length-1]+a[engines.length])/2
      }
      summary[mode+' '+name]=Object.fromEntries(['fps','cpu','rss','bytes'].map(k=>[k,med(k)]))
    }
  }
  if (pixels.before) {
    assert(pixels.before.equals(pixels.bediz))
    assert(varied.before.equals(varied.bediz))
    for (const mode of ['png','vary-png'])
      assert(readFileSync(prefix+'bediz-'+mode+'.bin').equals(readFileSync(prefix+'before-'+mode+'.bin')))
  }
  const quality = {}
  if (landscape) {
    for (const [mode, output] of [['fixed',pixels],['vary',varied]]) {
      let error=0, max=0
      for (let i=0;i<output.bediz.length;i++) {
        if (i%4===3) {
          assert(output.bediz[i]===255 && output.napi[i]===255)
          continue
        }
        const d=Math.abs(output.bediz[i]-output.napi[i])
        error+=d
        max=Math.max(max,d)
      }
      quality[mode]={mae:error/(960*320*3), max}
    }
  } else {
    const errorFor = wave ? waveError : seriesError
    for (const name of engines) quality[name]=errorFor(pixels[name],scene)
    assert(quality.bediz.edgePixels>0 && quality.bediz.edgeMax<=1.5)
  }
  console.table(summary)
  console.table(quality)
  writeFileSync(prefix+'node.json',JSON.stringify({summary,quality,results},null,2))
}
