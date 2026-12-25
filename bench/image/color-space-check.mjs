// Compare consumer-visible pixels separately from premultiplied storage.
import assert from 'node:assert/strict'
import * as bediz from 'bediz'
import * as napi from '@napi-rs/canvas'

const w = 256, h = 256
let seed = 173
const bytes = Uint8ClampedArray.from({length:w*h*4}, () =>
  (seed = (Math.imul(seed,1664525)+1013904223)>>>0)>>>24)
const context = (lib,colorSpace) => lib.createCanvas(w,h).getContext('2d',{colorSpace})
const read = ctx => ctx.getImageData(0,0,w,h).data
function transfer(lib, from, to) {
  const data = new lib.ImageData(bytes,w,h,{colorSpace:from})
  const src = context(lib,from)
  src.putImageData(data,0,0)
  const put = context(lib,to)
  put.putImageData(data,0,0)
  const draw = context(lib,to)
  draw.drawImage(src.canvas,0,0)
  const pattern = context(lib,to)
  pattern.fillStyle = pattern.createPattern(data,'repeat')
  pattern.fillRect(0,0,w,h)
  return {put, draw, pattern, read:src.getImageData(0,0,w,h,{colorSpace:to}).data}
}
for (const from of ['srgb','display-p3']) {
  const to = from === 'srgb' ? 'display-p3' : 'srgb'
  const a = transfer(bediz,from,to), b = transfer(napi,from,to)
  assert.deepEqual(a.read,b.read)
  for (const op of ['put','draw','pattern']) {
    assert.deepEqual(read(a[op]),read(b[op]))
    const raw = a[op].canvas.data(), ref = b[op].canvas.data()
    let count = 0, max = 0
    for (let i=0; i<raw.length; i++) {
      const delta = Math.abs(raw[i]-ref[i])
      if (!delta) continue
      count++
      max = Math.max(max,delta)
      assert.equal(raw[i],Math.min(ref[i],ref[i|3]))
    }
    console.log(from,to,op,'straight RGBA matched, raw differences', {count,max})
  }
}

for (const type of ['linear','radial','conic']) {
  const render = lib => {
    const ctx = lib.createCanvas(w,64).getContext('2d',{colorSpace:'display-p3'})
    const gradient = type === 'linear' ? ctx.createLinearGradient(0,0,w,0) :
      type === 'radial' ? ctx.createRadialGradient(128,32,1,128,32,130) :
        ctx.createConicGradient(0,128,32)
    gradient.addColorStop(0,'red')
    gradient.addColorStop(0.5,'blue')
    gradient.addColorStop(1,'#10bf64')
    ctx.fillStyle = gradient
    ctx.fillRect(0,0,w,64)
    return ctx.canvas.data()
  }
  const actual = render(bediz), expected = render(napi)
  let max = 0, count = 0
  for (let i=0;i<actual.length;i++) {
    const d = Math.abs(actual[i]-expected[i])
    max = Math.max(max,d)
    if (d) count++
  }
  assert(max <= 1)
  console.log(type,{count,max})
}

for (const encoder of [bediz,napi]) {
  const ctx = context(encoder,'display-p3')
  ctx.fillStyle = 'rgb(32,128,223)'
  ctx.fillRect(0,0,w,h)
  const png = ctx.canvas.encodeSync('png')
  for (const reader of [bediz,napi]) {
    const image = await reader.loadImage(png)
    for (const space of ['srgb','display-p3']) {
      const dst = context(reader,space)
      dst.drawImage(image,0,0)
      const expected = space === 'srgb' ? [31,128,223,255] : [63,126,216,255]
      assert.deepEqual(dst.canvas.data(),Buffer.alloc(w*h*4,Buffer.from(expected)))
    }
  }
}
console.log('PNG profiles matched for both encoders, decoders and target spaces')
