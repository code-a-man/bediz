// Compare premultiplied RGBA, including the transparent background. Force a
// full read of the surface in both engines before the next frame starts.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const engines = {bediz:'bediz', napi:'@napi-rs/canvas'}
if (process.env.BEDIZ_BEFORE) engines.before=process.env.BEDIZ_BEFORE
const backgrounds = ['white','transparent','#414367']
const alpha = [0.1,0.25,0.3,0.5,0.7,0.75,0.9]

function draw(api,i,w,h) {
  const c=api.createCanvas(2*w,h)
  const x=c.getContext('2d')
  x.fillStyle=backgrounds[i%3]
  x.fillRect(0,0,2*w,h)
  const gradient=x.createLinearGradient(0,0,w,0)
  gradient.addColorStop(0,'red')
  gradient.addColorStop(1,'blue')
  x.fillStyle=gradient
  x.shadowColor='lime'
  x.shadowOffsetX=w
  x.globalAlpha=alpha[i%7]
  x.fillRect(0,0,w,h)
  return c.data()
}

if (process.argv[2]) {
  const api=require(engines[process.argv[2]])
  for(let i=0;i<63;i++) draw(api,i,192,64)
  const cpu=process.cpuUsage(), start=process.hrtime.bigint()
  let bytes=0
  for(let i=0;i<1260;i++) bytes+=draw(api,i,192,64).length
  const elapsed=Number(process.hrtime.bigint()-start)
  const {user,system}=process.cpuUsage(cpu)
  console.log(JSON.stringify({fps:Math.round(1260e9/elapsed),cpuUs:(user+system)/1260,
    rss:process.resourceUsage().maxRSS/1024,bytes:bytes/1260}))
} else {
  const names=Object.keys(engines)
  const results={}
  for(let i=0;i<names.length*2;i++) {
    for(const engine of names) {
      const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine],{encoding:'utf8'})
      assert.equal(run.status,0,run.stderr)
      ;(results[engine]??=[]).push(JSON.parse(run.stdout))
    }
    names.push(names.shift())
  }
  const summary={}
  for(const name of names) {
    const row=summary[name]={}
    for(const key of ['fps','cpuUs','rss','bytes']) {
      const samples=results[name].map(x=>x[key]).sort((a,b)=>a-b)
      row[key]=+((samples[names.length-1]+samples[names.length])/2).toFixed(2)
    }
    let different=0,max=0
    for(let i=0;i<21;i++) {
      const a=draw(require(engines[name]),i,32,8)
      const b=draw(require(engines.napi),i,32,8)
      for(let y=0;y<8;y++) for(let j=128;j<256;j++) {
        const d=Math.abs(a[256*y+j]-b[256*y+j])
        if(d) different++
        max=Math.max(max,d)
      }
    }
    row.different=different
    row.max=max
    if(name==='bediz') assert.equal(different,0)
  }
  console.table(summary)
  writeFileSync('out/gradient-shadow.json',JSON.stringify({summary,results},null,2))
}
