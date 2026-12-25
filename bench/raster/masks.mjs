// Recreate the mask fixtures from tiny-skia 3f723f6 with the public Canvas API.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

function draw(create, name, size) {
  const ctx = create(size,size).getContext('2d')
  const circle = p => {
    ctx.beginPath()
    ctx.arc(p,p,50,0,2*Math.PI)
    ctx.clip()
  }
  ctx.fillStyle = '#327f96c8'
  if (name === 'intersect-aa') {
    circle(75)
    circle(125)
  } else if (name === 'circle-bottom-right-aa') {
    circle(100)
  } else if (name === 'rect-ts') {
    // The fixture transforms the vertices with y' = y - 0.3x + 15.
    ctx.moveTo(10,22)
    ctx.lineTo(90,-2)
    ctx.lineTo(90,78)
    ctx.lineTo(10,102)
    ctx.closePath()
    ctx.clip()
  } else if (name === 'skip-dest') {
    ctx.fillRect(5,5,60,60)
    const src = create(200,200)
    const other = src.getContext('2d')
    other.fillStyle = '#327f96c8'
    other.fillRect(35,35,60,60)
    ctx.rect(40,40,40,40)
    ctx.clip()
    ctx.drawImage(src,0,0)
    return ctx.getImageData(0,0,size,size).data
  } else {
    if (name === 'rect-aa') ctx.rect(10.5,10,80,80.5)
    else ctx.rect(10,10,80,80)
    ctx.clip()
  }
  ctx.fillRect(0,0,size,size)
  return ctx.getImageData(0,0,size,size).data
}

// Independently integrate the intersection of both disks and a pixel.
// Per strip, the two chord intervals and the pixel must all overlap.
function intersectionAlpha(x,y) {
  const strips = 512
  let area = 0
  for (let j=0;j<strips;j++) {
    const v = y+(j+0.5)/strips
    const a = 2500-(v-75)**2, b = 2500-(v-125)**2
    if (a<=0 || b<=0) continue
    const left = Math.max(x,75-Math.sqrt(a),125-Math.sqrt(b))
    const right = Math.min(x+1,75+Math.sqrt(a),125+Math.sqrt(b))
    area += Math.max(0,right-left)
  }
  return area*200/strips
}

for (const name of ['rect','rect-aa','rect-ts','circle-bottom-right-aa','intersect-aa','skip-dest']) {
  const tiny = PNG.sync.read(readFileSync('others/tiny-skia/tests/images/mask/'+name+'.png'))
  const size = tiny.width
  const actual = draw(bediz,name,size)
  const reference = draw(napi,name,size)
  // Area of a quarter disk, or two equal disks with centres 50√2 apart.
  const expected = name === 'circle-bottom-right-aa' ? Math.PI*625 :
    name === 'intersect-aa' ? 2500*(Math.PI/2-1) :
    name === 'rect-ts' ? 80*80-4/0.3 : undefined
  if (expected) {
    for (const [engine,data] of [['bediz',actual],['tiny-skia',tiny.data],['napi-rs',reference]]) {
      let alpha = 0
      for (let i=3;i<data.length;i+=4) alpha+=data[i]
      const error = alpha/200-expected
      if (engine === 'bediz') assert(Math.abs(error)<1)
      console.log(name,engine,'area error',error.toFixed(3))
    }
  }
  const geometry = name==='intersect-aa' ? Float64Array.from({length:size*size},
    (_,i)=>intersectionAlpha(i%size,Math.floor(i/size))) : null
  if (geometry) {
    let worst = 0
    for (let i=0;i<geometry.length;i++) worst = Math.max(worst,Math.abs(geometry[i]-actual[4*i+3]))
    console.log(name,'maximum Bediz alpha error vs integrated area',worst)
    assert(worst<=1)
  }
  for (const [ref,data] of [['tiny-skia',tiny.data],['napi-rs',reference]]) {
    assert.equal(actual.length,data.length)
    let changed = 0, maxAlpha = 0, maxRGB = 0, sum = 0
    for (let i=0;i<data.length;i+=4) {
      const a = actual[i+3], b = data[i+3]
      const delta = Math.abs(a-b)
      if (delta) changed++
      sum += delta
      if (geometry && delta>40) {
        // Retain disagreements only if the reference itself exceeds the
        // existing tolerance and Bediz rounds to the geometric answer.
        assert(Math.abs(geometry[i/4]-b)>40 && Math.round(geometry[i/4])===a)
      }
      maxAlpha = Math.max(maxAlpha,delta)
      for (let j=i;j<i+3;j++) {
        maxRGB = Math.max(maxRGB,Math.abs(Math.round(actual[j]*a/255)-Math.round(data[j]*b/255)))
      }
    }
    if (name === 'rect-ts' && ref === 'tiny-skia') {
      // Its non-AA fixture can differ only on the two sloping edges.
      assert(changed <= 2*80+2*24)
    } else if (expected) {
      assert((geometry || maxAlpha <= 40) && maxRGB <= 24 && changed <= 200)
    } else {
      assert.equal(changed,0)
      assert(maxRGB <= 1)
    }
    console.log(name,ref,{changed,maxAlpha,maxRGB,sum})
  }
}
