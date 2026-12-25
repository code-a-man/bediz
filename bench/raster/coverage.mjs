// Independent reference for bench/paint.mjs. Measure ideal alpha using
// subpixel samples on exact circles and dash lengths along the perimeter.
import assert from 'node:assert/strict'
import { createCanvas as bediz } from 'bediz'
import { createCanvas as napi } from '@napi-rs/canvas'

const grid = Number(process.argv[2] ?? 32)
assert(Number.isInteger(grid) && grid >= 4 && grid <= 128)
const w = 640, h = 256
const half = 432 + 112 + 24*Math.PI
const perimeter = 2*half

function draw(create, phase, stroke) {
  const ctx = create(w,h).getContext('2d')
  ctx.save()
  ctx.translate(320,128)
  ctx.rotate(0.05+phase/100)
  ctx.roundRect(-240,-80,480,160,[12,36])
  ctx.restore()
  if (stroke) {
    ctx.lineWidth=3
    ctx.setLineDash([10,5])
    ctx.lineDashOffset=phase
    ctx.stroke()
  } else ctx.fill()
  return ctx.getImageData(0,0,w,h).data
}

// Opposite corners have the same radius. Rotate the lower half by π.
// The start is (-228,-80), then 432 straight pixels and a radius-36 arc.
function sample(x,y,phase) {
  const u = y < 0 ? x : -x
  const v = Math.abs(y)
  let d,s
  if (u > 204) {
    if (v > 44) {
      d = Math.hypot(u-204,v-44)-36
      s = 432+36*Math.atan2(u-204,v-44)
    } else {
      d = u-240
      s = 432+18*Math.PI+44-v
    }
  } else if (u < -228) {
    if (v > 68) {
      d = Math.hypot(-228-u,v-68)-12
      s = perimeter-6*Math.PI+12*Math.atan2(v-68,-228-u)
    } else {
      d = -u-240
      s = perimeter-6*Math.PI-68+v
    }
  } else {
    d = v-80
    s = u+228
  }
  if (phase < 0) return d
  if (y >= 0) s = (s+half)%perimeter
  return Number(d <= 0) + (Math.abs(d) <= 1.5 && (s+phase)%15 < 10 ? 2 : 0)
}

const stats = {}
for (let phase=0;phase<17;phase++) {
  const draws = [bediz,napi].flatMap(create=>[draw(create,phase,false),draw(create,phase,true)])
  const rows = ['bedizFill','bedizStroke','napiFill','napiStroke'].map(key=>
    stats[key] ??= {absolute:0, max:0, over32:0})
  const c=Math.cos(0.05+phase/100), s=Math.sin(0.05+phase/100)
  let fillArea=0, strokeArea=0
  for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
    const x=i+0.5-w/2, y=j+0.5-h/2
    const d=sample(x*c+y*s,y*c-x*s,-1)
    let fill=Number(d<0), stroke=0
    // A pixel centre is at most sqrt(0.5) from any point in its square.
    if (Math.abs(d) <= 1.5+Math.SQRT1_2) {
      fill=0
      for (let b=0;b<grid;b++) for (let a=0;a<grid;a++) {
        const u=x+(a+0.5)/grid-0.5, v=y+(b+0.5)/grid-0.5
        const bits=sample(u*c+v*s,v*c-u*s,phase)
        fill+=bits&1
        stroke+=bits>>1
      }
      fill/=grid*grid
      stroke/=grid*grid
    }
    fillArea+=fill
    strokeArea+=stroke
    for (let k=0;k<4;k++) {
      const delta=Math.abs(draws[k][(j*w+i)*4+3]-Math.round(255*(k%2?stroke:fill)))
      rows[k].absolute+=delta
      rows[k].max=Math.max(rows[k].max,delta)
      if (delta>32) rows[k].over32++
    }
  }
  const ink=t=>10*Math.floor(t/15)+Math.min(t%15,10)
  const expectedFill = 480*160-(1-Math.PI/4)*2*(12**2+36**2)
  const expectedStroke = 3*(ink(perimeter+phase)-ink(phase))
  assert(Math.abs(fillArea-expectedFill)<128/grid)
  assert(Math.abs(strokeArea-expectedStroke)<128/grid)
}
console.log({grid,pixels:17*w*h,stats})
