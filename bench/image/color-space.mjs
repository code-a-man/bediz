// Paired CPU runs, including a fresh canvas, conversion and premultiplied readback.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const w = 320, h = 240
const engines = ['bediz', '@napi-rs/canvas']
const [engine, colorSpace] = process.argv.slice(2)
if (engine) {
  const { ImageData, createCanvas } = await import(engine)
  let seed = 173
  const data = Uint8ClampedArray.from({length:w*h*4}, (_, i) =>
    i%4 === 3 ? 255 : (seed = (Math.imul(seed,1664525)+1013904223)>>>0)>>>24)
  const src = new ImageData(data, w, h)
  let start, cpu, out
  for (let i=0; i<110; i++) {
    if (i === 10) { start = performance.now(); cpu = process.cpuUsage() }
    const c = createCanvas(w,h)
    c.getContext('2d', { colorSpace }).putImageData(src,0,0)
    out = c.data()
  }
  const fps = Math.round(100000/(performance.now()-start))
  const { user, system } = process.cpuUsage(cpu)
  console.log(JSON.stringify({ fps, cpuMs:(user+system)/1000, rssMiB:process.resourceUsage().maxRSS/1024 }))
  process.stdout.write(out)
} else {
  for (const space of ['srgb', 'display-p3']) {
    const rows=[]
    for (let i=0; i<5; i++) {
      const stats={}, bytes={}
      for (const name of i%2 ? engines.toReversed() : engines) {
        const buf=execFileSync(process.execPath,[fileURLToPath(import.meta.url),name,space])
        const split=buf.indexOf(10)
        stats[name]=JSON.parse(buf.subarray(0,split))
        bytes[name]=buf.subarray(split+1)
        assert.equal(bytes[name].length,w*h*4)
      }
      let max=0, different=0
      for (let k=0; k<w*h*4; k++) {
        const d=Math.abs(bytes.bediz[k]-bytes[engines[1]][k])
        if (d) different++
        max=Math.max(max,d)
      }
      console.log(space, JSON.stringify({stats,max,different}))
      assert(max <= (space === 'srgb' ? 0 : 1))
      rows.push(stats)
    }
    for (const name of engines) {
      const median = key => rows.map(r=>r[name][key]).sort((a,b)=>a-b)[2]
      console.log(space, name, median('fps'), 'frames/s', median('cpuMs'), 'CPU ms', median('rssMiB'), 'MiB')
    }
  }
}
