// A row of icons on a bot card. Reuse a decoded image and vary its position.
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'

const icon = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<circle cx="16" cy="16" r="15" fill="#5471dc"/>
<path d="M16 4L19 12L28 12L21 18L23 27L16 22L9 27L11 18L4 12L13 12Z" fill="#ffd268"/>
</svg>`)
const [engine, mode, format] = process.argv.slice(2)
const options = {compressionLevel:1,filters:8}
const w = 480, h = 96
if (engine && engine !== '--before') {
  const { createCanvas, loadImage } = await import(engine)
  const image = await loadImage(icon)
  let start, cpu, out
  for (let i=0; i<320; i++) {
    if (i === 20) { cpu = process.cpuUsage(); start = performance.now() }
    const dst = createCanvas(w,h)
    const ctx = dst.getContext('2d')
    const source = mode === 'load' ? await loadImage(icon) : image
    for (let j=0; j<6; j++) {
      const size = mode === 'resize' ? 44+(i+j)%17 : 56
      ctx.drawImage(source, 5+j*78+(i%8), 16, size, size)
    }
    out = format === 'png' ? dst.encodeSync('png',options) : dst.data()
  }
  const fps = Math.round(300000/(performance.now()-start))
  const {user,system}=process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,bytes:out.length,cpuMs:(user+system)/1000,rssMiB:process.resourceUsage().maxRSS/1024}))
  process.stdout.write(out)
} else {
  const names = ['bediz','@napi-rs/canvas']
  const before = engine === '--before' ? pathToFileURL(mode).href : undefined
  if (before) names.push('before')
  const rounds = before ? 9 : 5
  const middle = Math.floor(rounds/2)
  for (const output of ['data','png']) for (const scene of ['reuse','load','resize']) {
    const rows=[]
    for (let i=0; i<rounds; i++) {
      const stats={}, pixels={}
      let snapshot
      const start=i%names.length
      for(const name of names.slice(start).concat(names.slice(0,start))) {
        const entry=name==='before' ? before : name
        const data=execFileSync(process.execPath,[fileURLToPath(import.meta.url),entry,scene,output])
        const split=data.indexOf(10)
        stats[name]=JSON.parse(data.subarray(0,split))
        const out=data.subarray(split+1)
        assert.equal(out.length,stats[name].bytes)
        if (before && name!=='@napi-rs/canvas') {
          snapshot ??= out
          assert(snapshot.equals(out),'Bediz output changed')
        }
        pixels[name]=output==='png' ? PNG.sync.read(out).data : out
        assert.equal(pixels[name].length,w*h*4)
        // Canvas.data() is premultiplied. Compare the decoded PNG in the same space.
        if (output==='png') {
          const p=pixels[name]
          for(let j=0;j<p.length;j+=4) {
            for(let k=j;k<j+3;k++) p[k]=Math.round(p[k]*p[j+3]/255)
          }
        }
        for(let j=0;j<6;j++) {
          const size=scene==='resize' ? 44+(319+j)%17 : 56
          const k=4*((16+(size>>1))*w+12+j*78+(size>>1))
          assert.deepEqual([...pixels[name].subarray(k,k+4)],[255,210,104,255])
        }
      }
      let different=0, sum=0, max=0
      for(let j=0; j<w*h*4; j++) {
        const d=Math.abs(pixels.bediz[j]-pixels[names[1]][j])
        if (d) different++
        sum+=d
        max=Math.max(max,d)
      }
      const mae=sum/(w*h*4)
      console.log(JSON.stringify({output,scene,stats,different,max,mae}))
      rows.push(stats)
    }
    const ratios=rows.map(r=>r.bediz.fps/r[names[1]].fps).sort((a,b)=>a-b)
    console.log(output,scene,'paired ratio',ratios[middle].toFixed(2))
    for(const name of names) {
      const median=key=>rows.map(r=>r[name][key]).sort((a,b)=>a-b)[middle]
      console.log(output,scene,name,median('fps'),'frames/s',median('cpuMs'),'CPU ms',median('rssMiB'),'MiB',median('bytes'),'bytes')
    }
  }
}
