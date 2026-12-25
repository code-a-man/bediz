// Measure full synchronous PNG output and compare decoded premultiplied pixels.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const engines = ['bediz','napi']
const [width,height] = [400,160]
const frames = 512
async function load(engine) {
  const {createCanvas, ImageData} = await import(engine==='bediz'?'bediz':'@napi-rs/canvas')
  const tile = new ImageData(24,16)
  for (let y=0;y<16;y++) for (let x=0;x<24;x++) {
    tile.data.set([x*10, y*16, (x^y)*8, 96+(x+y)%5*39], (y*24+x)*4)
  }
  return {createCanvas,tile}
}
function transform(scene,i) {
  let m = {a:1,b:0,c:0,d:1}
  if (scene==='scale') m = {a:2,b:0,c:0,d:2}
  if (scene==='affine') m = {a:1.5,b:0.25,c:-0.25,d:1.5}
  if (scene==='rotate') m = {a:Math.cos(0.2),b:Math.sin(0.2),c:-Math.sin(0.2),d:Math.cos(0.2)}
  return {...m,e:i%16-8,f:3-i%8}
}

// Independent double-precision interpolation in premultiplied RGBA.
// This pass runs only after all timed processes have exited.
function reference(scene,i) {
  const {a,b,c,d,e,f} = transform(scene,i)
  const det = a*d-b*c
  const pixels = new Float64Array(width*height*4)
  const at = (x,y,k) => {
    x = (x%24+24)%24
    y = (y%16+16)%16
    const alpha = 96+(x+y)%5*39
    return k===3 ? alpha : [x*10,y*16,(x^y)*8][k]*alpha/255
  }
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const u = (d*(x+0.5-e)-c*(y+0.5-f))/det-0.5
    const v = (a*(y+0.5-f)-b*(x+0.5-e))/det-0.5
    const ix = Math.floor(u), iy = Math.floor(v)
    const fx = u-ix, fy = v-iy
    const base = 4*(y*width+x)
    for (let k=0;k<4;k++) {
      const row = j => at(ix,j,k)*(1-fx)+at(ix+1,j,k)*fx
      pixels[base+k] = row(iy)*(1-fy)+row(iy+1)*fy
    }
    if (scene==='over') {
      const t = 1-pixels[base+3]/255
      for (let k=0;k<4;k++) pixels[base+k] += t*[22,38,68,255][k]
    }
  }
  return pixels
}
function draw(api, scene, i) {
  const canvas = api.createCanvas(width,height)
  const ctx = canvas.getContext('2d')
  const p = ctx.createPattern(api.tile,'repeat')
  if (scene==='over') {
    ctx.fillStyle = '#162644'
    ctx.fillRect(0,0,width,height)
  }
  p.setTransform(transform(scene,i))
  ctx.fillStyle = p
  ctx.fillRect(0,0,width,height)
  return canvas.encodeSync('png',{ compressionLevel:1, filters:8 })
}
if (engines.includes(process.argv[2])) {
  const api = await load(process.argv[2])
  const scene = process.argv[3]
  for (let i=0;i<32;i++) draw(api,scene,i)
  const cpu = process.cpuUsage()
  const start = performance.now()
  let bytes = 0
  for (let i=0;i<frames;i++) bytes += draw(api,scene,i).length
  const fps = frames*1000/(performance.now()-start)
  const used = process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,bytes:bytes/frames,cpuMs:(used.user+used.system)/1000,rss:process.resourceUsage().maxRSS/1024}))
} else {
  const results = []
  for (const scene of ['tile','over','scale','affine','rotate']) {
    const runs = []
    for (let i=0;i<5;i++) {
      const row = {}
      for (const engine of i%2 ? [...engines].reverse() : engines) {
        const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,scene],{encoding:'utf8'})
        if (child.status !== 0) throw Error(child.stderr)
        row[engine] = JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const median = engine => Object.fromEntries(Object.keys(runs[0][engine]).map(k=>
      [k,runs.map(run=>run[engine][k]).sort((a,b)=>a-b)[2]]))
    const bediz = median('bediz'), napi = median('napi')
    const summary = {scene, bediz, napi, ratio:bediz.fps/napi.fps}
    results.push({summary,runs})
  }
  const apis = [await load('bediz'), await load('napi')]
  for (const {summary} of results) {
    let max = 0, error = 0, count = 0, bedizError = 0, napiError = 0
    for (let i=0;i<16;i++) {
      const ref = reference(summary.scene,i)
      const [a,b] = apis.map(api => PNG.sync.read(draw(api,summary.scene,i)))
      for (const img of [a,b]) {
        assert.equal(img.width,width)
        assert.equal(img.height,height)
        assert(img.data[(104*width+104)*4+3]>=96,'missing pattern')
      }
      for (let j=0;j<a.data.length;j++) {
        const sample = data => j%4===3 ? data[j] : Math.round(data[j]*data[j|3]/255)
        const left = sample(a.data), right = sample(b.data)
        bedizError += Math.abs(left-ref[j])
        napiError += Math.abs(right-ref[j])
        const d = Math.abs(left-right)
        error += d
        max = Math.max(max,d)
        count++
      }
    }
    summary.bediz.referenceMAE = bedizError/count
    summary.napi.referenceMAE = napiError/count
    assert(summary.bediz.referenceMAE < 1)
    Object.assign(summary,{mae:error/count,max})
    console.log(JSON.stringify(summary))
  }
  mkdirSync('out',{recursive:true})
  writeFileSync('out/pattern-results.json',JSON.stringify(results,null,2))
}
