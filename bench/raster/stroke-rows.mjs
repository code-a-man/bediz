// Fresh canvas and path, including the premultiplied readback on every frame.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const width=480, height=320, frames=180, warmup=12, rounds=6
const engines={bediz:'bediz',napi:'@napi-rs/canvas'}
if(process.env.BEDIZ_BASELINE) engines.before=resolve(process.env.BEDIZ_BASELINE)

function draw(api,scene) {
  const canvas=api.createCanvas(width,height), ctx=canvas.getContext('2d')
  const path=new api.Path2D()
  if(scene==='frame') path.rect(10.3,10.5,452,284)
  else for(let j=0;j<12;j++) {
    const x=10+j*37
    if(scene==='blocks') path.rect(x+0.5,10.25,29,295)
    else {
      path.moveTo(x,8)
      path.lineTo(x+24,289)
    }
  }
  ctx.lineWidth=scene==='thin' ? 0.7 : 4.5
  ctx.fillStyle=ctx.strokeStyle='rgba(12,123,244,0.6)'
  if(scene==='blocks') ctx.fill(path)
  else ctx.stroke(path)
  return canvas.data()
}

if(process.argv[2]==='--run') {
  const api=await import(engines[process.argv[3]])
  let start,cpu,bytes
  for(let i=-warmup;i<frames;i++) {
    if(i===0) {cpu=process.cpuUsage(); start=performance.now()}
    bytes=draw(api,process.argv[4])
  }
  const fps=frames*1000/(performance.now()-start)
  const {user,system}=process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,cpu:(user+system)/1e6,rss:process.resourceUsage().maxRSS/1024,
    rgba:bytes.toString('base64')}))
} else {
  const results={}, summary={}, order=Object.keys(engines)
  for(const scene of ['lines','thin','frame','blocks']) {
    const pixels={}
    for(let i=0;i<rounds;i++) {
      for(const engine of order) {
        const key=scene+' '+engine
        const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--run',engine,scene],{encoding:'utf8'})
        assert.equal(run.status,0,run.stderr)
        const {rgba,...metrics}=JSON.parse(run.stdout)
        const data=Buffer.from(rgba,'base64')
        assert.equal(data.length,width*height*4)
        pixels[engine]??=data
        assert(pixels[engine].equals(data),key+' unstable pixels')
        results[key]??=[]
        results[key].push(metrics)
      }
      order.push(order.shift())
    }
    if(pixels.before) assert(pixels.before.equals(pixels.bediz),scene+' changed pixels')
    for(const engine of order) {
      const key=scene+' '+engine, rows=results[key]
      let error=0, max=0
      for(let i=3;i<pixels[engine].length;i+=4) {
        const delta=Math.abs(pixels[engine][i]-pixels.napi[i])
        error+=delta
        max=Math.max(max,delta)
      }
      summary[key]={alphaMae:error/(width*height),alphaMax:max}
      for(const field of Object.keys(rows[0])) {
        const v=rows.map(r=>r[field]).sort((a,b)=>a-b)
        summary[key][field]=+((v[rounds/2-1]+v[rounds/2])/2).toFixed(4)
      }
    }
  }
  console.table(summary)
  mkdirSync('out',{recursive:true})
  writeFileSync('out/stroke-rows.json',JSON.stringify({width,height,frames,warmup,rounds,summary,results},null,2))
}
