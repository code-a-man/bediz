// Prepare one RGBA card per request. Each timed iteration imports it into a
// new Canvas and encodes to memory. Decode through the same reader afterwards.
import { unique } from '../unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

import { rgbError } from '../diff.mjs'
import { order, packages, pngSync } from '../engines.mjs'
const filename = i => 'out/export-card-'+i+'.rgba'
const cases = {jpeg92:['jpeg',92], jpeg100:['jpeg',100], webp100:['webp',100], gif:['gif'], defaultPng:['png'], png:['png',{compressionLevel:1,filters:8}]}

function prepare(api,source,name) {
  const {width,height,data} = source
  const input = new api.ImageData(new Uint8ClampedArray(data),width,height)
  return () => {
    const c = api.createCanvas(width,height)
    c.getContext('2d').putImageData(input,0,0)
    const [format, options] = cases[name]
    if (format === 'png') return pngSync(c, options)
    if (!c.encodeSync && format === 'jpeg') return c.toBuffer('image/jpeg', { quality: options / 100 })
    return c.encodeSync(...cases[name])
  }
}

if (Object.hasOwn(packages,process.argv[2])) {
  const api = await import(packages[process.argv[2]])
  const name = process.argv[3], frames = name==='gif'||name==='webp100'?10:50
  const draw = Array.from({length:frames+4},(_,i)=>prepare(api,{width:960,height:320,data:readFileSync(filename(i))},name))
  for (let i=0;i<4;i++) draw[i]()
  const cpu = process.cpuUsage(), start = performance.now()
  const outputs=[]
  for (let i=0;i<frames;i++) outputs.push(draw[i+4]())
  const fps = frames*1000/(performance.now()-start), used = process.cpuUsage(cpu)
  unique(outputs,frames)
  const bytes=outputs.reduce((n,p)=>n+p.length,0)
  console.log(JSON.stringify({fps,bytes:bytes/frames,cpuMs:(used.user+used.system)/1000/frames,rss:process.resourceUsage().maxRSS/1024}))
} else {
  const {levelCard} = await import('../card.mjs')
  const profiles = JSON.parse(readFileSync('out/profiles.json'))
  const napi = await import('@napi-rs/canvas')
  const apis = {napi,bediz:await import('bediz'),canvas:await import('canvas')}
  mkdirSync('out',{recursive:true})
  for(let i=0;i<54;i++){
    const png = await levelCard(profiles[i],readFileSync('out/avatar-'+i+'.png'))
    const src = PNG.sync.read(png)
    assert(src.data.every((v,i)=>i%4!==3||v===255))
    writeFileSync(filename(i),src.data)
  }
  const src = {width:960,height:320,data:readFileSync(filename(4))}
  const results = []
  for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(cases)) {
    const engines = ['jpeg','png'].includes(cases[name][0]) ? Object.keys(packages) : ['bediz','napi']
    const runs = []
    for (let i=0;i<5;i++) {
      const row = {}
      for (const engine of order(engines,i)) {
        const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,name],{encoding:'utf8'})
        if (child.status!==0) throw Error(child.stderr)
        row[engine] = JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const summary = {name}
    for (const engine of engines) {
      const stats = Object.fromEntries(Object.keys(runs[0][engine]).map(k=>
        [k,runs.map(run=>run[engine][k]).sort((a,b)=>a-b)[2]]))
      const output = prepare(apis[engine],src,name)()
      writeFileSync('out/export-'+engine+'-'+name+'.'+cases[name][0],output)
      const error = await rgbError(napi, output, src)
      if (cases[name][0]==='png'||name==='webp100') assert.equal(error.mae,0)
      summary[engine] = {...stats, ...error}
    }
    summary.ratio=summary.bediz.fps/summary.napi.fps
    results.push({summary,runs})
    console.log(JSON.stringify(summary))
  }
  writeFileSync('out/export-results.json',JSON.stringify(results,null,2))
}
