// Identical AVIF bytes per format, fresh image and canvas on every draw.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const width=320, height=240, frames=75, warmup=6, rounds=6
const engines={bediz:'bediz',napi:'@napi-rs/canvas'}
if(process.env.BEDIZ_BASELINE) engines.before=resolve(process.env.BEDIZ_BASELINE)

function encode(api,w,h,chromaSubsampling,quality,opaque) {
  const ctx=api.createCanvas(w,h).getContext('2d'), img=ctx.createImageData(w,h)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const i=y*w+x
    if(opaque===undefined) img.data.set([x%256,y,(x+y)%27<4?255:128,x<240?255:(319-x)*3],4*i)
    else img.data.set([i*29%256,i*37%256,129,opaque?255:(i*7+45)%256],4*i)
  }
  ctx.putImageData(img,0,0)
  return ctx.canvas.encodeSync('avif',{quality,threads:1,speed:8,chromaSubsampling})
}

async function draw(api,bytes,w,h) {
  const image=await api.loadImage(Buffer.from(bytes))
  if(image.width!==w || image.height!==h) throw Error("Unexpected image dimensions")
  const canvas=api.createCanvas(w,h)
  canvas.getContext('2d').drawImage(image,0,0)
  return canvas.data()
}

if(process.argv[2]==='--run') {
  const api=await import(engines[process.argv[3]]), bytes=readFileSync(0)
  let start,cpu,pixels
  for(let i=-warmup;i<frames;i++) {
    if(i===0) {cpu=process.cpuUsage(); start=performance.now()}
    pixels=await draw(api,bytes,width,height)
  }
  const fps=frames*1000/(performance.now()-start)
  const {user,system}=process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,cpuMs:(user+system)/frames/1000,rssMiB:process.resourceUsage().maxRSS/1024,
    rgba:pixels.toString('base64')}))
} else {
  const napi=await import(engines.napi), bediz=await import(engines.bediz)
  let checks=0
  for(const [w,h] of [[1,1],[1,5],[3,1],[3,2],[2,3],[5,3],[9,8],[16,17],[31,19],[32,32]]) {
    for(const opaque of [true,false]) for(const chroma of [0,1,2,3]) for(const quality of [80,100]) {
      for(const [encoder,api] of Object.entries({napi,bediz})) {
        const bytes=encode(api,w,h,chroma,quality,opaque)
        const a=await draw(napi,bytes,w,h), b=await draw(bediz,bytes,w,h)
        assert(a.equals(b),JSON.stringify({encoder,w,h,opaque,chroma,quality}))
        checks++
      }
    }
  }
  const order=Object.keys(engines), results={}, summary={}
  for(const chroma of [0,2]) {
    const input=encode(napi,width,height,chroma,80)
    const reference=await draw(napi,input,width,height)
    for(let round=0;round<rounds;round++) {
      for(const engine of order) {
        const key=(chroma===0?'444 ':'420 ')+engine
        const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--run',engine],{input,encoding:'utf8'})
        assert.equal(run.status,0,run.stderr)
        const {rgba,...metrics}=JSON.parse(run.stdout)
        const pixels=Buffer.from(rgba,'base64')
        assert.equal(pixels.length,reference.length)
        let different=0,max=0
        for(let i=0;i<pixels.length;i++) if(pixels[i]!==reference[i]) {
          different++
          max=Math.max(max,Math.abs(pixels[i]-reference[i]))
        }
        if(engine!=='before') assert.equal(different,0,key)
        summary[key]={bytes:input.length,different,max}
        results[key]??=[]
        results[key].push(metrics)
      }
      order.push(order.shift())
    }
  }
  for(const [key,rows] of Object.entries(results)) for(const field of Object.keys(rows[0])) {
    const v=rows.map(row=>row[field]).sort((a,b)=>a-b)
    summary[key][field]=+((v[rounds/2-1]+v[rounds/2])/2).toFixed(4)
  }
  console.log(checks,'pixel comparisons passed across both encoders')
  console.table(summary)
  mkdirSync('out',{recursive:true})
  writeFileSync('out/avif-decode.json',JSON.stringify({width,height,frames,warmup,rounds,checks,inputEncoder:'napi',summary,results},null,2))
}
