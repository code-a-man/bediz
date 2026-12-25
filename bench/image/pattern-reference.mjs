// Recreate the repeating triangle from tiny-skia 3f723f6 tests/integration/pattern.rs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

function draw(create, name) {
  const tile = create(20,20)
  const t = tile.getContext('2d')
  t.fillStyle = '#327f96c8'
  t.moveTo(0,20)
  t.lineTo(20,20)
  t.lineTo(10,0)
  t.closePath()
  t.fill()
  const ctx = create(200,200).getContext('2d')
  const p = ctx.createPattern(tile,'repeat')
  if (name !== 'repeat-nearest') p.setTransform({a:1.5,c:-0.4,d:-0.8,e:5,f:1})
  ctx.imageSmoothingEnabled = name==='filter-bilinear'
  ctx.fillStyle = p
  ctx.fillRect(10,10,180,180)
  return ctx.getImageData(0,0,200,200).data
}

// The triangle edges move half a pixel per row, crossing pixel boundaries
// only at integral y. Midpoint integration therefore gives exact coverage.
function reference() {
  const wrap = n => (n%20+20)%20
  function alpha(x,y) {
    const half = (wrap(y)+0.5)/2
    return 200*Math.max(0, Math.min(wrap(x)+1,10+half)-Math.max(wrap(x),10-half))
  }
  const pixels = new Uint8ClampedArray(200*200*4)
  for (let y=10;y<190;y++) for (let x=10;x<190;x++) {
    const v = (y+0.5-1)/-0.8
    const u = (x+0.5-5+0.4*v)/1.5
    const i = Math.floor(u-0.5), j = Math.floor(v-0.5)
    const fx = u-0.5-i, fy = v-0.5-j
    const row = k => alpha(i,k)*(1-fx)+alpha(i+1,k)*fx
    pixels[(y*200+x)*4+3] = row(j)*(1-fy)+row(j+1)*fy
  }
  return pixels
}

function diff(a,b) {
  assert.equal(a.length,b.length)
  let max = 0, sum = 0, count = 0
  for (let i=3;i<a.length;i+=4) {
    const delta = Math.abs(a[i]-b[i])
    if (delta) count++
    max = Math.max(max,delta)
    sum += delta
  }
  return {max, sum, count}
}

for (const name of ['repeat-nearest','filter-nearest','filter-bilinear']) {
  const tiny = PNG.sync.read(readFileSync('others/tiny-skia/tests/images/pattern/'+name+'.png')).data
  const a = draw(bediz,name), b = draw(napi,name)
  const comparison = {bedizTiny:diff(a,tiny),napiTiny:diff(b,tiny),bedizNapi:diff(a,b)}
  console.log(name,comparison)
  if (name==='filter-bilinear') {
    const ref = reference()
    const analytic = {bediz:diff(a,ref),tiny:diff(tiny,ref),napi:diff(b,ref)}
    console.log('bilinear vs analytic alpha',analytic)
    assert(analytic.bediz.max<=1)
  } else {
    assert.equal(comparison.bedizTiny.max,0)
    assert.equal(comparison.bedizNapi.max,0)
  }
}
