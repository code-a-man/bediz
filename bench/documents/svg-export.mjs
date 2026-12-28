// Measure only SVG production. Decode both documents with the same independent
// reader outside timing, and compare them to the direct Canvas raster.
import { unique } from '../unique.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const engines = { bediz:'bediz', napi:'@napi-rs/canvas' }
if (process.env.BEDIZ_BEFORE) engines.before = process.env.BEDIZ_BEFORE
const counts = { geometry:2000, pattern:400, images:120 }
const width = 320, height = 144
async function setup(engine) {
  const api = require(engines[engine])
  const avatar = await api.loadImage(readFileSync('out/avatar.png'))
  const tile = api.createCanvas(12, 8)
  const t = tile.getContext('2d')
  t.fillStyle = '#ea512d'
  t.fillRect(0,0,8,8)
  t.fillStyle = '#ffb442'
  t.fillRect(8,0,4,8)
  return (name, i, raster=false) => {
    const c = raster ? api.createCanvas(width,height) : api.createCanvas(width,height,api.SvgExportFlag.NoPrettyXML)
    const x = c.getContext('2d')
    x.fillStyle = '#172439'
    x.fillRect(0,0,width,height)
    const bar = x.createLinearGradient(14,0,290,0)
    bar.addColorStop(0,'#f56336')
    bar.addColorStop(1,'#ffdb83')
    x.fillStyle = bar
    x.fillRect(14,116+Math.floor(i/240),45+i*97%240,8)
    x.save()
    x.translate(i%7,0)
    if (name === 'images') {
      x.globalAlpha = 0.8
      for (let k=0;k<4;k++) x.drawImage(avatar,22,22,108,108,12+75*k,20,66,66)
    } else if (name === 'pattern') {
      const fill = x.createPattern(tile,'repeat')
      x.fillStyle = fill
      x.fillRect(13,9,284,15)
      fill.setTransform(new api.DOMMatrix().translate(4,3).rotate(15).scale(1.5,1))
      x.strokeStyle = fill
      x.lineWidth = 6
      for (let k=0;k<6;k++) x.strokeRect(16+k*48,38,34,52)
    } else {
      x.beginPath()
      x.rect(10,10,288,90)
      x.clip()
      x.strokeStyle = '#fff1d3'
      x.setLineDash([7,3])
      x.lineWidth = 3
      x.beginPath()
      x.moveTo(10,67)
      x.bezierCurveTo(80,-10,160,150,310,22)
      x.stroke()
    }
    x.restore()
    return raster ? x.getImageData(0,0,width,height).data : c.getContent()
  }
}

function compare(a,b) {
  assert.equal(a.length,width*height*4)
  assert.equal(a.length,b.length)
  let total=0, max=0, large=0
  for (let i=0;i<a.length;i+=4) {
    let peak=0
    for (let k=i;k<i+4;k++) {
      const d=Math.abs(a[k]-b[k])
      total+=d
      peak=Math.max(peak,d)
    }
    if (peak>32) large++
    max=Math.max(max,peak)
  }
  return {mae:+(total/a.length).toFixed(3),max,large}
}

// Exercise each repetition axis and an integer nearest-neighbor crop without
// interpolation noise. A soft gradient shadow checks SVG source alpha.
function checkPixels(Resvg) {
  const api=require('bediz')
  const tile=api.createCanvas(6,4), t=tile.getContext('2d')
  t.fillStyle='red'
  t.fillRect(0,0,3,4)
  t.fillStyle='blue'
  t.fillRect(3,0,3,4)
  for (const kind of ['repeat','repeat-x','repeat-y','no-repeat','image','shadow']) {
    const c=api.createCanvas(width,height,api.SvgExportFlag.NoPrettyXML)
    const x=c.getContext('2d')
    x.fillStyle='white'
    x.fillRect(0,0,width,height)
    x.translate(2,3)
    x.globalAlpha=0.8
    if (kind==='shadow') {
      const g=x.createLinearGradient(4,0,64,0)
      g.addColorStop(0,'#ff000000')
      g.addColorStop(1,'red')
      x.fillStyle=g
      x.shadowColor='blue'
      x.shadowOffsetY=20
      x.fillRect(4,0,60,16)
    } else if (kind==='image') {
      x.imageSmoothingEnabled=false
      x.drawImage(tile,1,0,4,4,10,10,40,32)
    } else {
      const p=x.createPattern(tile,kind)
      p.setTransform(new api.DOMMatrix().translate(14,11))
      x.fillStyle=p
      x.fillRect(3,5,68,44)
    }
    const pixels=x.getImageData(0,0,width,height).data
    const xml=c.getContent()
    assert(!xml.toString().includes('<image width="320"'))
    const {max}=compare(new Resvg(xml).render().pixels,pixels)
    assert(max<=(kind==='shadow'?1:0),kind+' max error '+max)
  }
}

if (process.argv[2]) {
  const draw = await setup(process.argv[2])
  const result={}
  for (const [name,n] of Object.entries(counts)) {
    for (let i=0;i<30;i++) draw(name,i)
    const cpu=process.cpuUsage(), start=process.hrtime.bigint()
    const outputs=[]
    for (let i=0;i<n;i++) outputs.push(draw(name,i+30))
    const ns=Number(process.hrtime.bigint()-start)
    const {user,system}=process.cpuUsage(cpu)
    unique(outputs,n)
    const bytes=outputs.reduce((sum,p)=>sum+p.length,0)
    result[name]={fps:Math.round(n*1e9/ns),cpuUs:(user+system)/n,bytes:Math.round(bytes/n),rss:process.resourceUsage().maxRSS/1024}
  }
  console.log(JSON.stringify(result))
} else {
  const names=Object.keys(engines)
  const results={}
  for(let round=0;round<names.length*2;round++) {
    for(const name of names) {
      const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{encoding:'utf8'})
      assert.equal(r.status,0,r.stderr)
      ;(results[name]??=[]).push(JSON.parse(r.stdout))
    }
    names.push(names.shift())
  }
  const {Resvg}=require('@resvg/resvg-js')
  checkPixels(Resvg)
  const summary={}
  for (const engine of names) {
    const draw=await setup(engine)
    for (const name of Object.keys(counts)) {
      const stats={}
      for (const key of ['fps','cpuUs','rss','bytes']) {
        const v=results[engine].map(s=>s[name][key]).sort((a,b)=>a-b)
        stats[key]=+((v[names.length-1]+v[names.length])/2).toFixed(2)
      }
      const xml=draw(name,3)
      writeFileSync('out/'+engine+'-'+name+'.svg',xml)
      const decoded = new Resvg(xml).render().pixels
      const pixels=draw(name,3,true)
      const diff=compare(decoded,pixels)
      if (engine==='bediz' && name==='pattern') {
        // Offset viewport and translated context must not shift the tile phase.
        assert.deepEqual(Buffer.from(decoded.subarray(0,30*width*4)),Buffer.from(pixels.subarray(0,30*width*4)))
        assert.equal(xml.toString().match(/data:image\/png/g)?.length,1)
      }
      if (engine==='bediz' && name==='images') {
        assert.equal(diff.large,0)
        assert.equal(xml.toString().match(/<use /g)?.length,4)
        assert.equal(xml.toString().match(/data:image\/png/g)?.length,1)
      }
      assert(decoded.some((v,i)=>i%4===0 && v>120),name)
      summary[engine+' '+name]={...stats,...diff}
    }
  }
  console.table(summary)
  writeFileSync('out/svg-export.json',JSON.stringify({summary,results},null,2))
}
