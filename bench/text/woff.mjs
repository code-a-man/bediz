// Compare registration on fresh buffers, then use one registered face for
// all labels. No system font fallback or disk access in timed operations.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const files = globSync('others/napi-rs-canvas/__test__/fonts*/*.{[wW]off2,otf}')
const faces = process.argv.includes('--cff')
  ? ['Virgil.woff2','NotoSansCJKjp-Regular-subset-halt.otf']
  : ['Cascadia.woff2','iosevka-curly-regular.woff2']
const settings = {compressionLevel:1,filters:8}

function label(api,i) {
  const c=api.createCanvas(400,64)
  const ctx=c.getContext('2d')
  ctx.font='32px WebFace'
  ctx.fillStyle='#336fc4'
  const text='Level #'+(100+i)+'  AVATAR'
  const width=ctx.measureText(text).width
  ctx.fillText(text,6,45)
  return {width,png:c.encodeSync('png',settings)}
}

function measure(api,name) {
  const bytes=readFileSync(files.find(p=>basename(p)===name))
  const fonts=api.GlobalFonts
  const count=bytes.length>500000 ? 8 : 60
  const register=()=> {
    const key=fonts.register(Buffer.from(bytes),'WebFace')
    assert(key)
    assert(fonts.remove(key))
  }
  for(let i=0;i<3;i++) register()
  const start=performance.now()
  for(let i=0;i<count;i++) register()
  const registrations=count*1000/(performance.now()-start)
  assert(fonts.register(bytes,'WebFace'))
  for(let i=0;i<10;i++) label(api,i)
  const t=performance.now()
  let last
  for(let i=0;i<150;i++) last=label(api,i)
  const labels=150000/(performance.now()-t)
  const {userCPUTime,systemCPUTime,maxRSS}=process.resourceUsage()
  writeFileSync('out/'+process.argv[2]+'-'+name+'.png',last.png)
  return {registrations,labels,width:last.width,bytes:last.png.length,
    cpu:(userCPUTime+systemCPUTime)/1e6,rss:maxRSS/1024}
}

function compare() {
  const results=[]
  const engines=['bediz','napi']
  for(const name of faces) {
    const runs={bediz:[],napi:[]}
    for(let i=0;i<5;i++) {
      for(const engine of engines) {
        const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,name],{
          encoding:'utf8',env:{...process.env,DISABLE_SYSTEM_FONTS_LOAD:'1'}})
        assert.equal(r.status,0,r.stderr)
        runs[engine].push(JSON.parse(r.stdout))
      }
      engines.reverse()
    }
    const images=engines.map(e=>PNG.sync.read(readFileSync('out/'+e+'-'+name+'.png')).data)
    let sum=0,max=0
    for(let i=3;i<images[0].length;i+=4) {
      const delta=Math.abs(images[0][i]-images[1][i])
      max=Math.max(max,delta)
      sum+=delta
    }
    const summary={}
    for(const engine of engines) {
      const rows=runs[engine]
      summary[engine]=Object.fromEntries(Object.keys(rows[0]).map(key=>
        [key,+rows.map(r=>r[key]).sort((a,b)=>a-b)[2].toFixed(3)]))
    }
    const alpha={mae:sum*4/images[0].length,max}
    console.log(name,alpha)
    console.table(summary)
    results.push({name,summary,alpha,runs})
  }
  writeFileSync(process.argv.includes('--cff') ? 'out/cff.json' : 'out/woff.json',JSON.stringify(results,null,2))
}

if(process.argv[2]==='bediz' || process.argv[2]==='napi') {
  const api=await import(process.argv[2]==='bediz'?'bediz':'@napi-rs/canvas')
  console.log(JSON.stringify(measure(api,process.argv[3])))
} else compare()
