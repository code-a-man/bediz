// End-to-end putImageData + encodeSync. Decode only after the timed processes exit.
import { unique } from './unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const width=320, height=240, warmup=2, frames=12, rounds=4
const engines={bediz:'bediz', napi:'@napi-rs/canvas'}
const cases={}
for (const quality of [80,100]) {
  cases['avif-q'+quality]={format:'avif', options:{quality, chromaSubsampling:0, speed:8, threads:1}}
  cases['webp-q'+quality]={format:'webp', options:quality}
}

// Smooth color, hard edges, fine texture and an alpha ramp including invisible RGB.
const pixels=new Uint8ClampedArray(width*height*4)
let seed=0x51a7c0de
for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const noise=x<108 && y>135 ? (seed>>>26)-32 : 0
  const disk=Math.hypot(x-124,y-80)<62
  const alpha=x<240 ? 255 : Math.max(0,(303-x)*4)
  const i=(y*width+x)*4
  pixels[i]=disk ? 252 : 255*x/(width-1)+noise
  pixels[i+1]=disk ? 85 : 255*y/(height-1)-noise
  pixels[i+2]=(x+y)%47<4 ? 250 : 127+104*Math.sin((x-y)/37)+noise
  pixels[i+3]=alpha
}
const reference=Buffer.from(pixels)
for(let i=0;i<reference.length;i+=4) for(let k=i;k<i+3;k++)
  reference[k]=(pixels[k]*pixels[i+3]+127)/255

function difference(a,b) {
  assert.equal(a.length,b.length)
  let total=0, max=0, alphaMax=0, squared=0
  for(let i=0;i<a.length;i++) {
    const d=Math.abs(a[i]-b[i])
    total+=d
    squared+=d*d
    max=Math.max(max,d)
    if (i%4===3) alphaMax=Math.max(alphaMax,d)
  }
  const psnr=squared ? +(10*Math.log10(255*255*a.length/squared)).toFixed(2) : null
  return {mae:+(total/a.length).toFixed(4),max,alphaMax,psnr}
}

async function decode(api,bytes) {
  const img=await api.loadImage(bytes)
  assert.deepEqual([img.width,img.height],[width,height])
  const c=api.createCanvas(width,height)
  c.getContext('2d').drawImage(img,0,0)
  return c.data()
}

if(process.argv[2]==='--run') {
  const api=await import(engines[process.argv[3]])
  const {format,options}=cases[process.argv[4]]
  // Scroll the source vertically. The last frame aligns with the quality reference.
  const inputs=Array.from({length:warmup+frames},(_,i)=>{
    const split=(frames+warmup-1-i)*13*width*4
    const data=new Uint8ClampedArray(pixels.length)
    data.set(pixels.subarray(split))
    data.set(pixels.subarray(0,split),pixels.length-split)
    return new api.ImageData(data,width,height)
  })
  const outputs=[]
  let start,cpu,bytes
  for(let i=-warmup;i<frames;i++) {
    if(i===0) { cpu=process.cpuUsage(); start=performance.now() }
    const c=api.createCanvas(width,height)
    c.getContext('2d').putImageData(inputs[i+warmup],0,0)
    bytes=c.encodeSync(format,options)
    if(i>=0) outputs.push(bytes)
  }
  const fps=frames*1000/(performance.now()-start)
  const {user,system}=process.cpuUsage(cpu)
  const {maxRSS}=process.resourceUsage()
  unique(outputs,frames)
  const check=api.createCanvas(width,height)
  check.getContext('2d').putImageData(inputs.at(-1),0,0)
  assert(check.data().equals(reference))
  console.log(JSON.stringify({fps,cpu:(user+system)/1e6,rss:maxRSS/1024,
    bytes:outputs.reduce((n,p)=>n+p.length,0)/frames,output:bytes.toString('base64')}))
} else {
  const results={}, summary={}, quality={}, encoded={}
  const order=Object.keys(engines)
  for(const name of Object.keys(cases)) {
    const rows=results[name]=[]
    for(let i=0;i<rounds;i++) {
      const row={}
      for(const engine of order) {
        const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--run',engine,name],{encoding:'utf8'})
        assert.equal(run.status,0,run.stderr)
        const {output,...metrics}=JSON.parse(run.stdout)
        const key=name+' '+engine
        const data=Buffer.from(output,'base64')
        encoded[key]??=data
        assert(encoded[key].equals(data),key+' unstable bytes')
        row[engine]=metrics
      }
      rows.push(row)
      order.reverse()
    }
    for(const engine of order) {
      const key=name+' '+engine
      summary[key]={}
      for(const k of Object.keys(rows[0][engine])) {
        const values=rows.map(r=>r[engine][k]).sort((a,b)=>a-b)
        summary[key][k]=+((values[rounds/2-1]+values[rounds/2])/2).toFixed(4)
      }
    }
  }
  console.table(summary)
  for(const [key,bytes] of Object.entries(encoded)) {
    if(key.startsWith('avif')) assert.equal(bytes.toString('ascii',4,12),'ftypavif')
    else assert.equal(bytes.toString('ascii',8,12),'WEBP')
    const report=quality[key]={}
    const decoded={}
    for(const engine of order) {
      decoded[engine]=await decode(await import(engines[engine]),bytes)
      const error=report[engine]=difference(decoded[engine],reference)
      if(key.includes('q100')) assert(error.max<=1 && !error.alphaMax,key+' decoded by '+engine)
    }
    report.decoderDelta=difference(decoded.bediz,decoded.napi)
    if(key.startsWith('avif')) assert.equal(report.decoderDelta.max,0,key)
  }
  console.table(Object.fromEntries(Object.entries(quality).map(([k,v])=>[k,v.napi])))
  mkdirSync('out',{recursive:true})
  for (const engine of order) writeFileSync(`out/avif-q80-${engine}.avif`, encoded['avif-q80 '+engine])
  writeFileSync('out/codec-node.json',JSON.stringify({width,height,warmup,frames,rounds,cases,summary,quality,results},null,2))
}
