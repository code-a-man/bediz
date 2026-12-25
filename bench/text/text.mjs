// Compare the public APIs with a registered TrueType face and no system fallback.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { diff } from '../diff.mjs'

const spaced = process.argv.includes('--spacing')
const prefix = spaced ? 'spaced-text-' : 'text-'
const spacing = {letterSpacing:'0.075em',wordSpacing:'2px'}
const settings = {compressionLevel:1,filters:8}
const fields = ['width','actualBoundingBoxLeft','actualBoundingBoxRight','fontBoundingBoxAscent',
  'fontBoundingBoxDescent','actualBoundingBoxAscent','actualBoundingBoxDescent','hangingBaseline',
  'alphabeticBaseline','ideographicBaseline','emHeightAscent','emHeightDescent']
const labels = ['Ag','İpek','RANK #4','Çağrı ŞÜÖ','AVATAR','LEVEL 27','  A  ','7,480 / 10,000 XP',
  'Ayşe','Bediz','', ' ','To','j','A\nV','Test']
const engines = ['bediz','napi']
mkdirSync('out',{recursive:true})

async function load(engine) {
  const api = await import(engine==='bediz'?'bediz':'@napi-rs/canvas')
  assert(api.GlobalFonts.registerFromPath('assets/SpaceGrotesk-Bold.ttf','CardMetrics'))
  return api
}

function scene(api,i) {
  const c = api.createCanvas(480,128)
  const ctx = c.getContext('2d')
  ctx.fillStyle='#141c3a'
  ctx.fillRect(0,0,480,128)
  ctx.font='32px CardMetrics'
  if (spaced) Object.assign(ctx,spacing)
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  const name=labels[1+i%4]+' '+i
  const width=Math.min(400,ctx.measureText(name).width)
  ctx.fillStyle='#ef6c3f'
  ctx.fillRect(240-width/2,68,width,2)
  ctx.fillStyle='#fff'
  ctx.fillText(name,240,40,400)
  ctx.font='20px CardMetrics'
  ctx.textBaseline='bottom'
  ctx.textAlign='right'
  ctx.fillText('RANK #'+(i+1),452,115)
  ctx.textAlign='left'
  ctx.fillText('LEVEL '+(i%91+1),28,115)
  return c.encodeSync('png',settings)
}

function run(api,engine,mode) {
  const ctx=api.createCanvas(1,1).getContext('2d')
  ctx.font='32px CardMetrics'
  if (spaced) Object.assign(ctx,spacing)
  const image=mode==='png'
  const count=image?200:20000
  const batch=image?1:100
  let value=0, bytes
  const samples=[]
  for(let i=-count/10;i<count;i+=batch) {
    const t=process.hrtime.bigint()
    if(image) bytes=scene(api,i+count/10)
    else for(let j=0;j<batch;j++) {
      const n=i+j+count/10
      const m=ctx.measureText(mode==='repeat'?labels[n%labels.length]:'LEVEL '+n)
      value+=m.width+m.actualBoundingBoxRight+m.fontBoundingBoxAscent
    }
    if(i>=0) samples.push(Number(process.hrtime.bigint()-t)/batch)
  }
  if(bytes) writeFileSync('out/'+prefix+engine+'.png',bytes)
  else assert(value>0)
  samples.sort((a,b)=>a-b)
  const cpu=process.cpuUsage()
  return {rate:Math.round(1e9*samples.length/samples.reduce((a,b)=>a+b)),p50ns:samples[99],p99ns:samples[197],
    rssMiB:process.resourceUsage().maxRSS/1024,cpuSec:(cpu.user+cpu.system)/1e6,bytes:bytes?.length??0}
}

// Recreate the full stream outside the timed child processes, including
// warm-up so the two renderers see the same sequence of cache operations.
async function compareFrames() {
  const apis = await Promise.all(engines.map(load))
  let pixels=0, changed=0, large=0, sum=0
  const sizes={bediz:[],napi:[]}
  for(let i=0;i<220;i++) {
    const [a,b]=apis.map((api,k)=>{
      const bytes=scene(api,i)
      sizes[engines[k]].push(bytes.length)
      const png=PNG.sync.read(bytes)
      assert.equal(png.width,480)
      assert.equal(png.height,128)
      return png.data
    })
    for(let j=0;j<a.length;j+=4){
      let peak=0
      for(let k=j;k<j+4;k++){
        const d=Math.abs(a[k]-b[k])
        sum+=d
        peak=Math.max(peak,d)
      }
      pixels++
      if(peak) changed++
      if(peak>32) large++
    }
  }
  return {pixels,changed,large,mae:sum/(4*pixels),sizes}
}

async function compare() {
  const ctxs=[]
  for(const key of engines) ctxs.push((await load(key)).createCanvas(1,1).getContext('2d'))
  const max=Object.fromEntries(fields.map(k=>[k,0]))
  let cases=0
  for(const size of [12,17.5,21,32,48]) for(const textAlign of ['left','right','center','start','end'])
    for(const direction of ['ltr','rtl']) for(const textBaseline of ['alphabetic','top','middle','bottom','ideographic','hanging']){
      for(const ctx of ctxs) {
        Object.assign(ctx,{font:size+'px CardMetrics',textAlign,direction,textBaseline})
        if (spaced) Object.assign(ctx,spacing)
      }
      for(const label of labels) {
        const [a,b]=ctxs.map(c=>c.measureText(label))
        for(const key of fields){
          const error=Math.abs(a[key]-b[key])
          assert(Number.isFinite(error))
          max[key]=Math.max(max[key],error)
        }
        cases++
      }
    }
  return {cases,max}
}

if(engines.includes(process.argv[2])){
  const engine=process.argv[2]
  console.log(JSON.stringify(run(await load(engine),engine,process.argv[3])))
} else {
  const results=[]
  for(const mode of ['repeat','unique','png']){
    const runs=[]
    for(let i=0;i<5;i++){
      const row={}
      for(const engine of i%2?[...engines].reverse():engines){
        const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,mode,...(spaced?['--spacing']:[])],{encoding:'utf8'})
        if(child.status!==0) throw Error(child.stderr)
        row[engine]=JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const medians={}
    for(const engine of engines){
      medians[engine]={}
      for(const k of Object.keys(runs[0][engine]))medians[engine][k]=runs.map(r=>r[engine][k]).sort((a,b)=>a-b)[2]
    }
    results.push({mode,runs,medians})
    console.log(mode,medians)
  }
  const metrics=await compare()
  const delta=diff(prefix+'bediz',prefix+'napi')
  const frames=await compareFrames()
  const {pixels,changed,large,mae}=frames
  console.log(metrics,delta,{pixels,changed,large,mae})
  writeFileSync('out/'+prefix+'results.json',JSON.stringify({settings,spacing:spaced?spacing:undefined,metrics,delta,frames,results},null,2))
}
