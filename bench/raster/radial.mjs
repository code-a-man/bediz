// Match tiny-skia 3f723f6 tests/integration/gradients.rs in premultiplied RGBA.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

function draw(create, name, first, last, r0, x, y, r1) {
  const ctx = create(200,200).getContext('2d')
  // tiny-skia pads outside the sweep. Canvas pads before and after the stops.
  const g = name.startsWith('sweep-') ? ctx.createConicGradient(0,100,100)
    : ctx.createRadialGradient(100,100,r0,x,y,r1)
  g.addColorStop(first,'#327f96c8')
  g.addColorStop(last,'#dc8c4bb4')
  ctx.fillStyle = g
  ctx.fillRect(10,10,180,180)
  return ctx.getImageData(0,0,200,200).data
}

function compare(a,b,tangent) {
  assert.equal(a.length,b.length)
  let rgb = 0, alpha = 0, boundary = 0
  for (let i=0;i<a.length;i+=4) {
    // The focal fixture has its tangent at x=y. Both half planes are
    // checked normally. Count the singular line separately for each engine.
    if (tangent && (i/4)%200 === Math.floor(i/800)) {
      assert.equal(a[i+3],0)
      if (b[i+3]) boundary++
      continue
    }
    alpha = Math.max(alpha,Math.abs(a[i+3]-b[i+3]))
    for (let j=i;j<i+3;j++) {
      rgb = Math.max(rgb,Math.abs(Math.round(a[j]*a[i+3]/255)-Math.round(b[j]*b[i+3]/255)))
    }
  }
  return {rgb,alpha,boundary}
}

for (const [name,...args] of [
  ['simple-radial-hq',0.25,1,0,100,100,100],
  ['concentric-radial',0,1,30,100,100,90],
  ['conical-greater-radial',0.25,0.75,0,120,80,10],
  ['conical-smaller-radial',0,1,60,150,100,30],
  ['focal-on-circle-radial',0.25,0.75,0,120,80,28.29],
  ['well-behaved-radial',0.25,0.75,0,120,80,100],
  ['sweep-gradient',135/360,225/360],
  ['sweep-gradient-full',0,1],
]) {
  const tiny = PNG.sync.read(readFileSync('others/tiny-skia/tests/images/gradients/'+name+'.png'))
  const pixels = draw(bediz,name,...args)
  const tangent = name === 'focal-on-circle-radial'
  const delta = {tiny:compare(pixels,tiny.data,tangent),napi:compare(pixels,draw(napi,name,...args),tangent)}
  assert.equal(delta.tiny.boundary,0)
  console.log(name,delta)
  for (const {rgb,alpha} of Object.values(delta)) {
    assert(alpha <= (tangent || name.startsWith('sweep-') ? 1 : 0))
    assert(rgb <= 1)
  }
}
