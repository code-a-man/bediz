// Recreate all six tiny-skia 3f723f6 tests/integration/stroke.rs scenes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

const scenes = [
  ['zero-len-subpath-butt-cap', () => Infinity],
  ['zero-len-subpath-square-cap', (x,y) => Math.max(Math.abs(x-50),Math.abs(y-50))-10],
  ['zero-len-subpath-round-cap', (x,y) => Math.hypot(x-50,y-50)-10],
  ['round-caps-and-large-scale', (x,y) => Math.hypot(Math.max(60-x,x-140,0),y-100)-48],
  ['circle', (x,y) => Math.abs(Math.hypot(x-100,y-100)-50)-1],
  ['round-cap-join'],
]

function draw(create, name, size, extend = false) {
  const ctx = create(size,size).getContext('2d')
  ctx.strokeStyle = '#327f96c8'
  if (name === 'round-caps-and-large-scale') {
    ctx.scale(16,16)
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.moveTo(60/16,100/16)
    ctx.lineTo(140/16,100/16)
  } else if (name === 'circle') {
    ctx.lineWidth = 2
    ctx.arc(100,100,50,0,2*Math.PI)
  } else if (name === 'round-cap-join') {
    ctx.lineWidth = 30
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.moveTo(170,30)
    ctx.lineTo(30.553378,99.048418)
    ctx.bezierCurveTo(30.563658,99.066835,30.546308,99.280724,30.557592,99.305282)
  } else {
    ctx.lineWidth = 20
    ctx.lineCap = name.split('-')[3]
    ctx.moveTo(50,50)
    ctx.lineTo(50,50)
    if (extend) {
      // Keep the same visible geometry while giving the path nonzero bounds.
      ctx.moveTo(-30,-30)
      ctx.lineTo(-20,-30)
    }
  }
  ctx.stroke()
  return ctx.getImageData(0,0,size,size).data
}

// Only sample near a boundary. The farthest corner is sqrt(1/2) from the centre.
function coverage(distance,x,y) {
  const d = distance(x+0.5,y+0.5)
  if (Math.abs(d)>Math.SQRT1_2) return d<0 ? 200 : 0
  let inside = 0
  for (let j=0;j<64;j++) for (let i=0;i<64;i++) {
    if (distance(x+(i+0.5)/64,y+(j+0.5)/64)<0) inside++
  }
  return Math.round(200*inside/4096)
}

for (const [name,distance] of scenes) {
  const {width,height,data:tiny} = PNG.sync.read(readFileSync('others/tiny-skia/tests/images/stroke/'+name+'.png'))
  assert.equal(width,height)
  const point = name.startsWith('zero-len')
  if (point) {
    for (const create of [bediz,napi]) assert(!draw(create,name,width).some(Boolean),name)
  }
  const actual = draw(bediz,name,width,point)
  const expected = distance && Uint8Array.from({length:width*height},(_,i)=>coverage(distance,i%width,Math.floor(i/width)))
  for (const [engine,data] of [['bediz',actual],['tiny-skia',tiny],['napi-rs',draw(napi,name,width,point)]]) {
    let max = 0, sum = 0, alpha = 0
    assert.equal(data.length,width*height*4)
    for (let i=3;i<data.length;i+=4) {
      const diff = Math.abs(data[i]-(expected ? expected[i>>2] : actual[i]))
      sum += diff
      max = Math.max(max,diff)
      alpha += data[i]
    }
    if (!expected) {
      // For the short cubic only compare the two references with Bediz.
      assert(max<=32 && sum<=4200,name)
    } else if (name.includes('butt') || name.includes('square')) {
      assert.equal(sum,0,name)
    } else if (engine==='bediz') {
      assert(max<=3 && sum<=500,name)
    }
    console.log(name,engine,expected?'vs geometry':'vs bediz',{max,sum,alpha})
  }
}

// Check internal joins exactly at path vertices as well as off the centerline.
// Include transformed, overlapping and short segments with different miter limits.
let seed = 91833, queries = 0
const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296
for (let i=0; i<1200; i++) {
  const w = 3+i%67, h = 35
  const points = Array.from({length:3+i%7}, () => [random()*w, random()*h])
  const width = 1+random()*12, limit = 0.1+random()*16
  const [actual, expected] = [bediz,napi].map(create => {
    const ctx = create(w,h).getContext('2d')
    ctx.lineWidth = width
    ctx.miterLimit = limit
    ctx.lineCap = ['butt','square','round'][i%3]
    ctx.strokeStyle = i%2 ? '#00000099' : '#a6e9d8c0'
    if (i%3 === 0) ctx.scale(0.7,1.2)
    ctx.moveTo(...points[0])
    for (const p of points.slice(1)) ctx.lineTo(...p)
    if (i%3 !== 0) ctx.closePath()
    ctx.stroke()
    return ctx
  })
  const samples = Array.from({length:12}, () => [random()*w,random()*h])
  for (const [x,y] of [...points,...samples]) {
    assert.equal(actual.isPointInStroke(x,y), expected.isPointInStroke(x,y), `path ${i}, point (${x}, ${y})`)
    queries++
  }
}
console.log(queries,'stroke queries match napi-rs')
