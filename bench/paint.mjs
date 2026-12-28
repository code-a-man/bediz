// Same CPU-only JS calls and RGBA8 PNG settings, including canvas allocation.
import { unique } from './unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { order, packages, pngSync } from './engines.mjs'
import { PNG } from 'pngjs'

mkdirSync('out',{recursive:true})
const w = 640, h = 256
const cases = ['horizontal','vertical','diagonal','radial','conic','fillonly','strokeonly','paths']

const settings = {compressionLevel:1,filters:8}

function draw(c, name, i) {
  const ctx=c.getContext('2d')
  const n=i*37%70
  const g=name==='radial' ? ctx.createRadialGradient(256,128,0,256,128,320+n) :
    name==='conic' ? ctx.createConicGradient(n/30,320,128) :
    ctx.createLinearGradient(0,0,name==='vertical'?0:w+n,name==='horizontal'?0:h+n)
  g.addColorStop(0,'#131c41')
  g.addColorStop(0.35,'#833658')
  g.addColorStop(0.72,'#ef6c3f')
  g.addColorStop(1,'#ffd985')
  if (!['paths','fillonly','strokeonly'].includes(name)) {
    ctx.fillStyle=g
    ctx.fillRect(0,0,w,h)
    return
  }
  ctx.fillStyle='#131c41'
  ctx.fillRect(0,0,w,h)
  ctx.save()
  ctx.translate(320,128)
  ctx.rotate(0.05+n/100)
  ctx.beginPath()
  ctx.roundRect(-240,-80,480,160,[12,36])
  ctx.restore()
  if (name!=='strokeonly') {
    ctx.fillStyle=g
    ctx.fill()
  }
  if (name==='fillonly') return
  ctx.strokeStyle='#ffd985'
  ctx.lineWidth=3
  ctx.setLineDash([10,5])
  ctx.lineDashOffset=n
  ctx.stroke()
}

// Check all distinct inputs outside the timed child processes.
async function compare(name, other) {
  const apis = [await import('bediz'),await import(packages[other])]
  let changed=0,large=0,sum=0,max=0
  for(let i=0;i<70;i++) {
    const [a,b]=apis.map(api=>{
      const c=api.createCanvas(w,h)
      draw(c,name,i)
      return PNG.sync.read(pngSync(c,settings)).data
    })
    for(let j=0;j<a.length;j+=4){
      let peak=0
      for(let k=j;k<j+4;k++){
        const d=Math.abs(a[k]-b[k])
        sum+=d
        peak=Math.max(peak,d)
      }
      max=Math.max(max,peak)
      if(peak) changed++
      if(peak>32) large++
    }
  }
  return {pixels:70*w*h,changed,large,max,mae:sum/(70*w*h*4)}
}

function measure(api,name) {
  const samples=[]
  const now=process.hrtime.bigint
  const outputs=[]
  let bytes,total=0
  for(let i=0;i<70;i++) {
    const t=now()
    const c=api.createCanvas(w,h)
    draw(c,name,i)
    bytes=pngSync(c,settings)
    if(i>=10) { samples.push(Number(now()-t)/1e6); total+=bytes.length; outputs.push(bytes) }
  }
  unique(outputs,60)
  writeFileSync('out/paint-'+process.argv[2]+'-'+name+'.png',bytes)
  samples.sort((a,b)=>a-b)
  const cpu=process.cpuUsage()
  return {fps:Math.round(60000/samples.reduce((a,b)=>a+b)),p50:samples[29],p99:samples[59],
    size:total/60,rss:process.resourceUsage().maxRSS/1024,cpu:(cpu.user+cpu.system)/1e6}
}

if (process.argv[2]) {
  const api=await import(packages[process.argv[2]])
  console.log(JSON.stringify(measure(api,process.argv[3])))
} else {
  const results=[]
  for (const name of cases) {
    const engines = name === 'conic' ? ['bediz','napi'] : Object.keys(packages)
    const images={}
    const runs=[]
    for(let round=0;round<5;round++){
      const row={}
      for(const engine of order(engines,round)) {
        const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,name],{encoding:'utf8'})
        if(child.status!==0)throw Error(child.stderr)
        row[engine]=JSON.parse(child.stdout)
        const bytes=readFileSync('out/paint-'+engine+'-'+name+'.png')
        assert.equal(bytes[25],6)
        const png=PNG.sync.read(bytes)
        assert.equal(png.width,w)
        assert.equal(png.height,h)
        if(images[engine])assert(png.data.equals(images[engine]))
        else images[engine]=png.data
      }
      runs.push(row)
    }
    const medians={}
    for(const engine of engines) {
      const stats={}
      for(const k of Object.keys(runs[0][engine]))stats[k]=runs.map(r=>r[engine][k]).sort((a,b)=>a-b)[2]
      medians[engine]=stats
    }
    const delta=await compare(name,'napi')
    const canvasDelta=engines.includes('canvas') ? await compare(name,'canvas') : null
    results.push({name,runs,medians,delta,canvasDelta})
    console.log(name,medians.bediz.fps,medians.napi.fps,medians.canvas?.fps,delta)
  }
  writeFileSync('out/paint-results.json',JSON.stringify({w,h,settings,results},null,2))
}
