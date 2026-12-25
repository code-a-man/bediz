// The same Node API boundary on all three engines. Each read consumes the previous write.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { order, packages, pngSync } from './engines.mjs'
const [w,h,warmup,count] = [960,320,20,120]
const key=process.argv[2]
if(key){
  const api=await import(packages[key])
  const canvas=api.createCanvas(w,h), ctx=canvas.getContext('2d')
  ctx.fillStyle='#1d326a'
  ctx.fillRect(0,0,w,h)
  let start,cpu
  for(let i=-warmup;i<count;i++){
    if(i===0){cpu=process.cpuUsage();start=performance.now()}
    const img=ctx.getImageData(0,0,w,h)
    img.data[(i+warmup)*4]=i+warmup
    ctx.putImageData(img,0,0)
  }
  const fps=1000*count/(performance.now()-start)
  const {user,system}=process.cpuUsage(cpu)
  const result=ctx.getImageData(0,0,w,h).data
  for(let i=0;i<count+warmup;i++)assert.equal(result[i*4],i)
  console.log(JSON.stringify({fps,cpuMs:(user+system)/1000,rss:process.resourceUsage().maxRSS/1024,hash:createHash('sha256').update(result).digest('hex')}))
  // The sample is for inspection only. Encoding is outside the measurement.
  mkdirSync('out',{recursive:true})
  writeFileSync(`out/rgba-${key}.png`,pngSync(canvas))
}else{
  const runs=[]
  for(let i=0;i<5;i++){
    const row={}
    for(const id of order(Object.keys(packages),i)){
      const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),id],{encoding:'utf8'})
      assert.equal(r.status,0,r.stderr)
      row[id]=JSON.parse(r.stdout)
    }
    assert.equal(row.bediz.hash,row.napi.hash)
    assert.equal(row.bediz.hash,row.canvas.hash)
    runs.push(row)
  }
  mkdirSync('out',{recursive:true})
  writeFileSync('out/rgba.json',JSON.stringify({w,h,warmup,count,runs},null,2))
}
