// Exercise subpixel coverage and image sampling independently of frame timing.
import assert from 'node:assert/strict'
import * as bediz from 'bediz'
import * as napi from '@napi-rs/canvas'

const sizes=[[1,1],[2,2],[3,5],[5,3],[8,8],[7,13],[17,5],[32,32],[100,7]]
const rects=[
  [0,0,0.1,0.1],[0,0,0.3,0.3],[0.3,0.6,0.52,0.52],[3.7,2.2,2.5,0.3],[0.3,0.6,1.4,0.6],
  [1,1,3.2,0.2],[1,1,0.2,3.2],[1.2,1.4,0.8,9],[0.125,0.75,15,0.75],[1.125,1.7,14.5,0.875],
  [0,0,0.99,14],[0,0,16,0.99],[0,0,0.5,16],[0,0,16,0.5],[0,0,16,0.25],[0,0,16,0.125],
  [-0.45,1.2,9.6,0.71],[1.5,2,0.5,1],[0,0,1,0.5],[0,0,0.5,1],[0,0,1,0.9]
]

function prepare(api,w,h,alpha,crop) {
  let seed=173
  const pixels=Uint8ClampedArray.from({length:w*h*4},(_,i)=>{
    if (!alpha && i%4===3) return 255
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed>>>24
  })
  const src=api.createCanvas(w,h)
  src.getContext('2d').putImageData(new api.ImageData(pixels,w,h),0,0)
  return (background,quality,rect)=>{
    const c=api.createCanvas(16,16),ctx=c.getContext('2d')
    if (background) {
      ctx.fillStyle='#90347080'
      ctx.fillRect(0,0,16,16)
    }
    if (quality==='off') ctx.imageSmoothingEnabled=false
    else ctx.imageSmoothingQuality=quality
    if (crop) ctx.drawImage(src,1,1,w-2,h-2,...rect)
    else ctx.drawImage(src,...rect)
    return c.data()
  }
}

let draws=0,bytes=0
for (const crop of [false,true]) {
  const sources=crop?[[6,7],...sizes.slice(2)]:sizes
  for (const [w,h] of sources) for (const alpha of [false,true]) {
    const draw=prepare(bediz,w,h,alpha,crop),ref=prepare(napi,w,h,alpha,crop)
    for (const bg of [false,true]) for (const quality of ['off','low','medium','high']) {
      for (const rect of rects) {
        const actual=draw(bg,quality,rect),expected=ref(bg,quality,rect)
        if (!actual.equals(expected)) {
          const i=actual.findIndex((v,j)=>v!==expected[j])
          assert.fail(JSON.stringify({w,h,crop,alpha,bg,quality,rect,i,actual:actual[i],expected:expected[i]}))
        }
        draws++
        bytes+=actual.length
      }
    }
  }
}
console.log({draws,bytes})
