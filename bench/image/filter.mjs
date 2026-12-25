// The same RGBA ramp as napi-rs filter-chrome, with a full pixel comparison
// and room on all sides for filters that move or spread the source.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import * as bediz from 'bediz'
import * as napi from '@napi-rs/canvas'

const filters = [
  'none', 'brightness(0.9)', 'contrast(2)', 'invert(1)', 'opacity(.5)', 'saturate(1.5)',
  'grayscale(60%)', 'sepia(80%)', 'hue-rotate(90deg)', 'grayscale(1) invert(1)',
  'opacity(.5) contrast(2)', 'blur(2px)', 'drop-shadow(5.5px 4px 2px #207cf9af)',
]
function draw(api, filter) {
  const src = api.createCanvas(256,4)
  const s = src.getContext('2d')
  const pixels = s.createImageData(256,4)
  for (let y=0;y<4;y++) {
    for (let x=0;x<256;x++) {
      pixels.data.set([x,(x*3)%256,255-x,[255,200,128,31][y]],(y*256+x)*4)
    }
  }
  s.putImageData(pixels,0,0)
  const c = api.createCanvas(288,36).getContext('2d')
  c.filter = filter
  assert.equal(c.filter,filter)
  c.drawImage(src,16,16)
  return c.getImageData(0,0,288,36).data
}

const rows = []
for (const filter of filters) {
  const a=draw(bediz,filter), b=draw(napi,filter)
  let active=0, changed=0, max=0, error=0, alpha=0
  for (let i=0;i<a.length;i+=4) {
    if (!a[i+3] && !b[i+3]) continue
    active++
    let peak=0
    for (let j=0;j<4;j++) {
      const sample = data => j===3 ? data[i+3] : Math.round(data[i+j]*data[i+3]/255)
      const delta = Math.abs(sample(a)-sample(b))
      error+=delta
      peak=Math.max(peak,delta)
      if (j===3) alpha=Math.max(alpha,delta)
    }
    if (peak) changed++
    max=Math.max(max,peak)
  }
  assert(active>0)
  rows.push({filter,active,changed,mae:error/(4*active),max,alpha})
}
console.table(rows)
mkdirSync('out',{recursive:true})
writeFileSync('out/filter-pixels.json',JSON.stringify(rows,null,2))
