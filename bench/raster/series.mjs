import { mkdirSync, writeFileSync } from 'node:fs'

export function prepareSeries(wave = false) {
  const rings = wave ? waveform() : [seriesRing()]
  const scene = {
    backdrop:[{color:0x172238,rings:[[0,0,960,0,960,320,0,320]]}],
    avatar:[], overlay:[{color:0x5edac3,rings}]
  }
  // The native executables read out/scene.json relative to their working directory.
  const dir = wave ? 'out/wave' : 'out/series'
  mkdirSync(dir+'/out',{recursive:true})
  process.chdir(dir)
  writeFileSync('out/scene.json',JSON.stringify(scene))
}

// A densely sampled area chart with many distinct vertex heights per row.
function seriesRing() {
  const ring = []
  for (let i=0; i<=4096; i++) {
    const t=i/4096
    ring.push(16+928*t,156+6*Math.sin(11*t)+3*Math.cos(19*t))
  }
  ring.push(944,176,16,176)
  return ring
}

function waveform() {
  return Array.from({length:232},(_,i)=>{
    const h=Math.round((6+100*Math.abs(Math.sin(i*0.27)*Math.cos(i*0.041)))*64)/64
    const x=16+i*4+(i%13+1)/16, right=x+2.125
    return [x,160-h,right,160-h,right,160+h,x,160+h]
  })
}

const rgb=color=>[color>>16,(color>>8)&255,color&255]

// The bars never share a pixel. Integrate their clipped area exactly.
export function waveError(data,scene) {
  const coverage=new Float64Array(960*320)
  for(const [l,t,r,,,b] of scene.overlay[0].rings) {
    for(let y=Math.floor(t);y<b;y++) for(let x=Math.floor(l);x<r;x++) {
      coverage[y*960+x]=(Math.min(r,x+1)-Math.max(l,x))*(Math.min(b,y+1)-Math.max(t,y))
    }
  }
  const bg=rgb(scene.backdrop[0].color), fg=rgb(scene.overlay[0].color)
  let count=0,sum=0,max=0
  for(const [i,a] of coverage.entries()) {
    const edge=a>0 && a<1
    if(edge) count++
    for(let k=0;k<3;k++) {
      const d=Math.abs(bg[k]*(1-a)+fg[k]*a-data[4*i+k])
      if(!edge && d) throw Error('incorrect solid pixel at '+i)
      if(edge) { sum+=d; max=Math.max(max,d) }
    }
  }
  return {edgePixels:count,edgeMae:+(sum/(3*count)).toFixed(4),edgeMax:+max.toFixed(3)}
}

// Independent of the horizontal edge sweep. Sample 256 vertical strips
// per column, using the exact covered height of each strip.
export function seriesError(data, scene) {
  const ring=scene.overlay[0].rings[0]
  const bg=rgb(scene.backdrop[0].color), fg=rgb(scene.overlay[0].color)
  let sum=0, max=0, count=0, j=0
  const heights = new Float64Array(256)
  for (let x=16; x<944; x++) {
    for (let k=0; k<heights.length; k++) {
      const u=x+(k+0.5)/heights.length
      while (u>ring[j+2]) j+=2
      const t=(u-ring[j])/(ring[j+2]-ring[j])
      heights[k]=ring[j+1]*(1-t)+ring[j+3]*t
    }
    for (let y=147; y<165; y++) {
      let a=0
      for (const h of heights) a+=Math.min(1,Math.max(0,y+1-h))
      a/=heights.length
      if (a===0 || a===1) continue
      const offset=(y*960+x)*4
      for (let i=0; i<3; i++) {
        const d=Math.abs(bg[i]*(1-a)+fg[i]*a-data[offset+i])
        sum+=d
        max=Math.max(max,d)
      }
      count++
    }
  }
  return {edgePixels:count,edgeMae:+(sum/(3*count)).toFixed(4),edgeMax:+max.toFixed(3)}
}
