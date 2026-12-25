// Compare pre-multiplied pixels across tile seams and sampling resolutions.
import assert from 'node:assert/strict'
import * as bediz from 'bediz'
import * as napi from '@napi-rs/canvas'
import {PNG} from 'pngjs'

const cos=Math.cos(0.2)*1.5, sin=Math.sin(0.2)*1.5
const transforms={
  plain:[1,1,0,0], translate:[1,1,-11,5], fractional:[1,1,0.3,-0.4],
  up:[1.5,1.5,0.3,0.7], double:[2,2,0,0], down:[0.3,0.3,0.3,0.7],
  quarter:[0.25,0.25,0,0], slight:[0.6,0.75,1.5,2.25], flip:[-1.5,1.5,5,0],
  shear:[1.5,1.5,4,-3,0.25,-0.25], rotation:[cos,cos,0.3,0.7,sin,-sin],
  small:[0.1,0.1,0,0], zoom:[3,3,0.3,0.7]
}
const sizes=[[1,1],[1,16],[2,2],[3,3],[4,5],[7,7],[8,8],[17,5],[32,40],[40,7],
  [51,15],[64,64],[97,83],[128,64],[152,152]]
const varied=Array.from({length:48},(_,i)=>[i*19%153+1,i*37%113+1])
// Cross the 4096-pixel axis and 65536-pixel area limits for packed samples.
const limits=[[4095,2],[4096,2],[4097,2],[2,4097],[257,256],[256,256]]

function source(width,height,alpha) {
  let seed=173
  const data=Buffer.alloc(width*height*4)
  for (let i=0;i<data.length;i++) {
    if (!alpha && i%4===3) data[i]=255
    else {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      data[i]=seed>>>24
    }
  }
  return PNG.sync.write({width,height,data})
}

function draw(api,image,width,height,mode,[a,d,e,f,b=0,c=0]) {
  const canvas=api.createCanvas(width,height)
  const ctx=canvas.getContext('2d')
  const pattern=ctx.createPattern(image,mode)
  pattern.setTransform({a,b,c,d,e,f})
  ctx.fillStyle=pattern
  ctx.fillRect(0,0,width,height)
  return canvas.data()
}

let scenes=0,bytes=0
for (const [width,height,tiles] of [[259,47,sizes],[131,17,varied],[513,257,limits]]) {
  for (const [w,h] of tiles) for (const alpha of [false,true]) {
    const png=source(w,h,alpha)
    const src=await bediz.loadImage(png),ref=await napi.loadImage(png)
    for (const mode of ['repeat','no-repeat','repeat-x','repeat-y']) {
      for (const [name,matrix] of Object.entries(transforms)) {
        if (tiles===limits && (mode!=='repeat' || !matrix[4])) continue
        const actual=draw(bediz,src,width,height,mode,matrix)
        const expected=draw(napi,ref,width,height,mode,matrix)
        if (!actual.equals(expected)) {
          const i=actual.findIndex((v,i)=>v!==expected[i])
          assert.fail(JSON.stringify({width,height,w,h,alpha,mode,name,i,actual:actual[i],expected:expected[i]}))
        }
        scenes++
        bytes+=actual.length
      }
    }
  }
}
console.log({scenes,bytes})
