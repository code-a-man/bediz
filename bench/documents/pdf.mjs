// Same Canvas commands and output options in isolated Node processes.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const engines = {bediz: 'bediz', napi: '@napi-rs/canvas'}
if (process.env.BEDIZ_BEFORE) engines.before = process.env.BEDIZ_BEFORE
const cases = {paths: 400, text: 80, sprites: 120}
const [engine, name] = process.argv.slice(2)
if (engine) {
  const {PDFDocument, GlobalFonts, createCanvas} = await import(engines[engine])
  assert(GlobalFonts.registerFromPath('assets/SpaceGrotesk-Bold.ttf', 'BedizPDF'))
  const source = createCanvas(128,128)
  const s = source.getContext('2d')
  for(let y=0;y<128;y+=16) for(let x=0;x<128;x+=16) {
    s.fillStyle = 'rgb('+x+','+y+',168)'
    s.fillRect(x,y,16,16)
  }
  function draw(i) {
    const doc = new PDFDocument({title:'Level '+i, compressionLevel:6, encodingQuality:101})
    const ctx = doc.beginPage(480,160)
    ctx.fillStyle='#172238'
    ctx.fillRect(0,0,480,160)
    ctx.fillStyle='#5edac3'
    ctx.fillRect(24,124,180+i%120,8)
    if (name==='paths') {
      ctx.beginPath()
      ctx.moveTo(24,100)
      for(let k=1;k<=48;k++)ctx.lineTo(24+9*k,80+16*Math.sin((k+i)/4))
      ctx.lineTo(456,112)
      ctx.lineTo(24,112)
      ctx.fill()
    } else if (name==='sprites') {
      for(let j=0;j<32;j++) ctx.drawImage(source,16*(j%8),16*(j>>3),16,16,24+26*(j%16),36+28*(j>>4),24,24)
    } else {
      ctx.font='32px BedizPDF'
      ctx.fillText('Çağrı A4',24,56)
      ctx.font='20px BedizPDF'
      ctx.fillText('LEVEL '+i,24,94)
      ctx.annotateLinkUrl(24,26,210,62,'https://example.com/profile/'+i)
    }
    doc.endPage()
    return doc.close()
  }
  for(let i=0;i<12;i++) draw(i)
  const start = process.hrtime.bigint()
  const cpu = process.cpuUsage()
  let data
  for(let i=0;i<cases[name];i++) data=draw(i)
  const ns = Number(process.hrtime.bigint()-start)
  const {user,system} = process.cpuUsage(cpu)
  assert.equal(data.toString('ascii',0,5),'%PDF-')
  writeFileSync('out/pdf/'+engine+'-'+name+'.pdf',data)
  console.log(JSON.stringify({fps:cases[name]*1e9/ns,cpuUs:(user+system)/cases[name],
    rss:process.resourceUsage().maxRSS/1024,bytes:data.length}))
} else {
  mkdirSync('out/pdf',{recursive:true})
  const results={}, summary={}
  const order = Object.keys(engines)
  for(const kind of Object.keys(cases)) {
    for(let r=0;r<order.length*2;r++) {
      for(const id of order) {
        const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),id,kind],{encoding:'utf8'})
        assert.equal(child.status,0,child.stderr)
        const row=JSON.parse(child.stdout)
        ;(results[id+' '+kind]??=[]).push(row)
      }
      order.push(order.shift())
    }
  }
  for(const [id,rows] of Object.entries(results)) {
    const row=summary[id]={}
    for(const k of Object.keys(rows[0])) {
      const values=rows.map(r=>r[k]).sort((a,b)=>a-b)
      row[k]=+((values[order.length-1]+values[order.length])/2).toFixed(2)
    }
  }
  console.table(summary)
  writeFileSync('out/pdf/results.json',JSON.stringify({summary,results},null,2))
}
