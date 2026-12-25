// Exercise row boundaries and fractional translations separately from timing.
import assert from 'node:assert/strict'
import * as bediz from 'bediz'
import * as napi from '@napi-rs/canvas'

const sources = [[1,1],[2,3],[7,8],[13,17],[39,52],[128,64],[7,1],[1,7]]
const targets = [[3,1],[11,7],[24,18],[127,31],[128,32],[255,64],[19,9],[27,33],[65,22],[16,9],[17,37],[100,100]]

function prepare(api, width, height, alpha) {
  const src = api.createCanvas(width,height)
  const ctx = src.getContext('2d')
  const image = ctx.createImageData(width,height)
  const data = image.data
  let state = 11
  for (let i=0;i<data.length;i++) {
    state = (Math.imul(state,1664525)+1013904223)>>>0
    data[i] = i%4===3 && !alpha ? 255 : state>>>24
  }
  ctx.putImageData(image,0,0)
  return (w,h,x,y,opacity) => {
    const canvas = api.createCanvas(w+3,h+3)
    const ctx=canvas.getContext('2d')
    if (opacity!==undefined) {
      ctx.fillStyle='rgba(124,165,213,0.8)'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.globalAlpha=opacity
    }
    ctx.drawImage(src,x,y,w,h)
    return canvas.data()
  }
}

let count = 0, bytes = 0
for (const alpha of [false,true]) {
  for (const [sx,sy] of sources) {
    const draw = prepare(bediz,sx,sy,alpha)
    const reference = prepare(napi,sx,sy,alpha)
    for (const [w,h] of targets) {
      for (const [x,y] of [[0,0],[0.3,0.6]]) {
        const actual = draw(w,h,x,y)
        const expected = reference(w,h,x,y)
        assert(actual.equals(expected),JSON.stringify({sx,sy,alpha,w,h,x,y,first:actual.findIndex((v,i)=>v!==expected[i])}))
        count++
        bytes+=actual.length
      }
    }
  }
}
for (const width of [1,3,4,7,8,9,15,16,17,255,256]) {
  const draw=prepare(bediz,width,3,true)
  const reference=prepare(napi,width,3,true)
  for (const [w,h] of [[width,3],[width*2,6],[Math.ceil(width/2),2]]) {
    for (const opacity of [0,0.01,0.1,0.25,0.5,0.7,0.9,1]) {
      const actual=draw(w,h,1,1,opacity),expected=reference(w,h,1,1,opacity)
      assert(actual.equals(expected),JSON.stringify({width,w,h,opacity,first:actual.findIndex((v,i)=>v!==expected[i])}))
      count++
      bytes+=actual.length
    }
  }
}
console.log(`${count} draws, ${bytes} matching premultiplied RGBA bytes`)
