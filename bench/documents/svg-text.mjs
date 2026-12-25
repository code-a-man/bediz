// Exercise the public conversion on changing labels. Raster comparison
// happens outside the timed region and uses the same reader for both.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { diff } from '../diff.mjs'

const engines = ['bediz', 'napi']
const source = (i) => `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="128"><rect width="480" height="128" fill="#14203a"/><g fill="white" font-family="SvgCard"><text x="24" y="49" font-size="32">Çağrı &amp; İpek ${i}</text><text x="24" y="100" font-size="20">LEVEL ${1+i%91} / RANK #${i+1}</text></g></svg>`

const engine = process.argv[2]
if (engine) {
  const api = await import(engine === 'bediz' ? 'bediz' : '@napi-rs/canvas')
  assert(api.GlobalFonts.registerFromPath('assets/SpaceGrotesk-Bold.ttf', 'SvgCard'))
  const samples = []
  let last
  for (let i=0;i<330;i++) {
    const xml = source(i)
    const start = process.hrtime.bigint()
    last = api.convertSVGTextToPath(xml)
    if (i>=30) samples.push(Number(process.hrtime.bigint()-start))
  }
  const cpu = process.cpuUsage()
  const rss = process.resourceUsage().maxRSS/1024
  assert(last.includes('<path'))
  assert(!last.includes('<text'))
  writeFileSync('out/svg-text-'+engine+'.svg',last)
  samples.sort((a,b)=>a-b)
  console.log(JSON.stringify({rate:Math.round(3e11/samples.reduce((a,b)=>a+b)),p50:samples[149]/1000,p99:samples[296]/1000,cpu:(cpu.system+cpu.user)/1e6,rss,bytes:last.length}))
} else {
  const results = []
  for (let i=0;i<5;i++) {
    const row = {}
    for (const name of i%2 ? [...engines].reverse() : engines) {
      const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{encoding:'utf8'})
      assert.equal(child.status,0,child.stderr)
      row[name] = JSON.parse(child.stdout)
    }
    results.push(row)
  }
  const bediz = await import('bediz')
  const napi = await import('@napi-rs/canvas')
  const { createCanvas, Image } = bediz
  for (const name of engines) {
    const image = new Image()
    image.src = readFileSync('out/svg-text-'+name+'.svg')
    await image.decode()
    const c = createCanvas(480,128)
    c.getContext('2d').drawImage(image,0,0)
    const png = c.encodeSync('png')
    assert(PNG.sync.read(png).data.some((value,i)=>i%4===0 && value>200))
    writeFileSync('out/svg-text-'+name+'.png',png)
    console.log(name,Object.fromEntries(Object.keys(results[0][name]).map(k=>[k,results.map(row=>row[name][k]).sort((a,b)=>a-b)[2]])))
  }
  const pixels = diff('svg-text-bediz','svg-text-napi')
  console.log(pixels)
  for (const api of [bediz,napi]) assert(api.GlobalFonts.registerFromPath('assets/SpaceGrotesk-Bold.ttf','SvgCard'))
  const series = {pixels:0, changed:0, large:0, mae:0}
  function raster(data) {
    const image = new Image()
    image.src = data
    const ctx = createCanvas(480,128).getContext('2d')
    ctx.drawImage(image,0,0)
    return ctx.getImageData(0,0,480,128).data
  }
  for (let i=0;i<330;i++) {
    const xml = source(i)
    const a = raster(bediz.convertSVGTextToPath(xml))
    const b = raster(napi.convertSVGTextToPath(xml))
    let inkA = 0, inkB = 0
    for(let p=0;p<a.length;p+=4) {
      if (a[p]>200) inkA++
      if (b[p]>200) inkB++
      let peak=0
      for(let c=p;c<p+4;c++) {
        const delta=Math.abs(a[c]-b[c])
        series.mae+=delta
        peak=Math.max(peak,delta)
      }
      if (peak) series.changed++
      if (peak>32) series.large++
      series.pixels++
    }
    assert(inkA>0 && inkB>0)
  }
  series.mae/=series.pixels*4
  console.log(series)
  writeFileSync('out/svg-text-results.json',JSON.stringify({results,pixels,series},null,2))
}
