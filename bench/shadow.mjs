// Measure full synchronous PNG output and compare decoded premultiplied pixels.
import { unique } from './unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { order, packages, pngSync } from './engines.mjs'

const avatar = process.argv.includes('--avatar')
const filtering = avatar || process.argv.includes('--filter')
const engines = filtering ? ['bediz','napi'] : Object.keys(packages)
const mode = avatar ? 'avatar-filter' : filtering ? 'filter' : 'shadow'
const [width,height] = avatar ? [208,208] : [400,160]
async function load(engine) {
  const api = await import(packages[engine])
  const image = avatar ? await api.loadImage(readFileSync('out/avatar.png')) : undefined
  return {createCanvas:api.createCanvas,image}
}
const radii = filtering ? [0, 2, 8] : [0, 4, 20]
const frames = 100
function draw(api, blur, i) {
  const canvas = api.createCanvas(width,height)
  const ctx = canvas.getContext('2d')
  if (avatar) {
    ctx.filter = 'grayscale('+(20+i%16*5)+'%)'+(blur?' blur('+blur+'px)':'')
    ctx.drawImage(api.image,28+Math.floor(i/16),28)
    return pngSync(canvas,{ compressionLevel:1, filters:8 })
  }
  if (filtering) ctx.filter = 'grayscale(60%) contrast(1.2) blur('+blur+'px)'
  ctx.shadowColor = '#142347a8'
  ctx.shadowBlur = filtering ? 0 : blur
  ctx.shadowOffsetY = 9
  ctx.shadowOffsetX = 4
  ctx.fillStyle = '#4865de'
  ctx.beginPath()
  ctx.roundRect(26,25,340,95,18)
  ctx.fill()
  ctx.shadowColor = '#15246088'
  ctx.fillStyle = '#f3fbff'
  ctx.beginPath()
  ctx.roundRect(47,65,80+(i*37%112)*2,14,7)
  ctx.fill()
  return pngSync(canvas,{ compressionLevel:1, filters:8 })
}

if (engines.includes(process.argv[2])) {
  const api = await load(process.argv[2])
  const blur = Number(process.argv[3])
  for (let i=0;i<12;i++) draw(api,blur,i)
  const cpu = process.cpuUsage()
  const start = performance.now()
  const outputs = []
  for (let i=0;i<frames;i++) outputs.push(draw(api,blur,i+12))
  const fps = frames*1000/(performance.now()-start)
  const used = process.cpuUsage(cpu)
  unique(outputs,frames)
  const bytes=outputs.reduce((n,p)=>n+p.length,0)
  console.log(JSON.stringify({fps,bytes:bytes/frames,cpuMs:(used.user+used.system)/1000,rss:process.resourceUsage().maxRSS/1024}))
} else {
  const results = []
  for (const blur of radii) {
    const runs = []
    for (let i=0;i<5;i++) {
      const row = {}
      for (const engine of order(engines,i)) {
        const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,blur,...process.argv.slice(2)],{encoding:'utf8'})
        if (child.status !== 0) throw Error(child.stderr)
        row[engine] = JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const median = engine => Object.fromEntries(Object.keys(runs[0][engine]).map(k=>
      [k,runs.map(run=>run[engine][k]).sort((a,b)=>a-b)[2]]))
    const bediz = median('bediz'), napi = median('napi')
    const summary = {blur, bediz, napi, ratio:bediz.fps/napi.fps}
    if (!filtering) summary.canvas = median('canvas')
    results.push({summary,runs})
  }
  mkdirSync('out',{recursive:true})
  for (const other of engines.slice(1)) {
    const apis = [await load('bediz'), await load(other)]
    for (const {summary} of results) {
      let max = 0, error = 0, count = 0
      for (let i=0;i<112;i++) {
        const [a,b] = apis.map((api,index) => {
          const bytes = draw(api,summary.blur,i)
          if (i === 0 && (index || other === 'napi')) {
            writeFileSync(`out/${mode}-${summary.blur}-${index ? other : 'bediz'}.png`,bytes)
          }
          return PNG.sync.read(bytes)
        })
        for (const img of [a,b]) {
          assert.equal(img.width,width)
          assert.equal(img.height,height)
          if (avatar) assert(img.data[(104*width+104)*4+3]>0,'missing avatar')
          else assert(img.data[(124*400+200)*4+3]>0,'missing shadow')
        }
        for (let j=0;j<a.data.length;j++) {
          const sample = data => j%4===3 ? data[j] : Math.round(data[j]*data[j|3]/255)
          const d = Math.abs(sample(a.data)-sample(b.data))
          error += d
          max = Math.max(max,d)
          count++
        }
      }
      if (other === 'napi') Object.assign(summary,{mae:error/count,max})
      else summary.canvasDelta = {mae:error/count,max}
    }
  }
  for (const {summary} of results) console.log(JSON.stringify(summary))
  writeFileSync('out/'+mode+'-results.json',JSON.stringify(results,null,2))
}
