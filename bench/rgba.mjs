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
  // Each step updates a different 64 x 32 tile. Verify every tile after timing.
  const index=i=>Math.floor(i/15)*32*w+i%15*64
  const colors=Array.from({length:warmup+count},(_,i)=>new Uint8Array([i,255-i,157,255]))
  let start,cpu
  for(let i=-warmup;i<count;i++){
    if(i===0){cpu=process.cpuUsage();start=performance.now()}
    const img=ctx.getImageData(0,0,w,h)
    const tile=i+warmup
    const startPixel=index(tile)
    const words=new Uint32Array(img.data.buffer,img.data.byteOffset,w*h)
    const color=colors[tile]
    const value=new Uint32Array(color.buffer)[0]
    for(let y=0;y<32;y++) words.fill(value,startPixel+y*w,startPixel+y*w+64)
    ctx.putImageData(img,0,0)
  }
  const fps=1000*count/(performance.now()-start)
  const {user,system}=process.cpuUsage(cpu)
  const result=ctx.getImageData(0,0,w,h).data
  for(let i=0;i<count+warmup;i++)assert.deepEqual([...result.subarray(index(i)*4,index(i)*4+4)],[...colors[i]])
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
