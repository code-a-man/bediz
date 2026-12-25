// Same 512px avatar and synchronous PNG options in isolated Node processes.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {PNG} from 'pngjs'

const engines = ['bediz','napi']
const path = 'out/avatar-512.png'
const frames = 160
const options = {compressionLevel:1,filters:8}

async function render(api, source, size, cold) {
  const image = cold ? await api.loadImage(source) : source
  const canvas = api.createCanvas(size+16,size+16)
  const ctx = canvas.getContext('2d')
  ctx.beginPath()
  ctx.arc(8+size/2,8+size/2,size/2,0,Math.PI*2)
  ctx.clip()
  ctx.drawImage(image,8,8,size,size)
  return canvas.encodeSync('png',options)
}

if (engines.includes(process.argv[2])) {
  const api = await import(process.argv[2]==='bediz'?'bediz':'@napi-rs/canvas')
  const size = Number(process.argv[3]), cold = process.argv[4]==='cold'
  const bytes = readFileSync(path)
  const source = cold ? bytes : await api.loadImage(bytes)
  for (let i=0;i<16;i++) await render(api,source,size,cold)
  const cpu = process.cpuUsage(), start = performance.now()
  let total = 0
  for (let i=0;i<frames;i++) total += (await render(api,source,size,cold)).length
  const fps = frames*1000/(performance.now()-start), used = process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,bytes:total/frames,cpuMs:(used.user+used.system)/1000,rss:process.resourceUsage().maxRSS/1024}))
} else {
  const {draw,fox} = await import('../scene.mjs')
  const napi = await import('@napi-rs/canvas')
  const tile = napi.createCanvas(512,512)
  const ctx = tile.getContext('2d')
  ctx.scale(512/152,512/152)
  ctx.translate(-40,-36)
  draw(ctx,fox())
  mkdirSync('out',{recursive:true})
  writeFileSync(path,tile.encodeSync('png'))
  const results = []
  for (const [size,mode] of [[128,'warm'],[152,'warm'],[152,'cold']]) {
    const runs = []
    for (let i=0;i<5;i++) {
      const row = {}
      for (const engine of i%2 ? [...engines].reverse() : engines) {
        const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,size,mode],{encoding:'utf8'})
        if (child.status !== 0) throw Error(child.stderr)
        row[engine] = JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const median = engine => Object.fromEntries(Object.keys(runs[0][engine]).map(k=>
      [k,runs.map(run=>run[engine][k]).sort((a,b)=>a-b)[2]]))
    const bediz = median('bediz'), reference = median('napi')
    const summary = {size,mode,bediz,napi:reference,ratio:bediz.fps/reference.fps}
    results.push({summary,runs})
  }
  for (const {summary} of results) {
    const {size,mode} = summary
    const pixels = []
    for (const api of [await import('bediz'),napi]) {
      const bytes = readFileSync(path)
      const png = await render(api,mode==='cold'?bytes:await api.loadImage(bytes),size,mode==='cold')
      const {width,height,data} = PNG.sync.read(png)
      assert.equal(width,size+16)
      assert.equal(height,width)
      assert(data[(width+1)*width*2+3]>0 && data[3]===0)
      pixels.push(data)
    }
    let error = 0, max = 0
    for(let i=0;i<pixels[0].length;i++) {
      const sample = p => i%4===3?p[i]:Math.round(p[i]*p[i|3]/255)
      const delta = Math.abs(sample(pixels[0])-sample(pixels[1]))
      max = Math.max(max,delta)
      error += delta
    }
    Object.assign(summary,{mae:error/pixels[0].length,max})
    console.log(JSON.stringify(summary))
  }
  writeFileSync('out/resize-results.json',JSON.stringify(results,null,2))
}
