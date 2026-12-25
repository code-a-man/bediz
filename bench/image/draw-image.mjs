// Reuse a decoded image, vary the destination and read back the entire frame.
// No PNG compression. Both engines return premultiplied RGBA through data().
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const cases = {
  enlarge:[152,512], shrink:[512,384], fractional:[152,256], subset:[512,256], sprites:[512,384],
  overlay:[512,512], fade:[152,512], vector:[96,400,160],
  patternUp:[152,384], patternDown:[152,384], patternRotate:[152,384], patternOnce:[152,384],
  patternPlain:[152,384], patternRotateSmall:[152,128], patternRotateLarge:[512,384],
  thinLow:[8,64,96], thinHigh:[8,64,96]
}
const engines=['bediz','napi']
const frames=60

async function prepare(api,name) {
  const [size,target,height]=cases[name]
  if (name.startsWith('thin')) {
    const src=api.createCanvas(size,size),ctx=src.getContext('2d')
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      ctx.fillStyle=`rgb(${x*30},${y*30},${(x+y)*15})`
      ctx.fillRect(x,y,1,1)
    }
    return i=>{
      const c=api.createCanvas(target,height),dst=c.getContext('2d')
      dst.imageSmoothingQuality=name==='thinHigh'?'high':'low'
      for (let j=0;j<height;j++) {
        dst.drawImage(src,0.25,j,1+(j*17+i%5)%63,[0.2,0.5,0.75,0.875][j%4])
      }
      return c.data()
    }
  }
  if (name==='vector') {
    const src=api.createCanvas(size,32),ctx=src.getContext('2d')
    const gradient=ctx.createLinearGradient(0,0,size,0)
    gradient.addColorStop(0,'#102030')
    gradient.addColorStop(1,'#203a50')
    ctx.fillStyle=gradient
    ctx.fillRect(0,0,size,32)
    for(let i=0;i<12;i++) {
      ctx.fillStyle=i%2?'#00dc40':'#ff3400'
      ctx.fillRect(i*8,4,4,(i*7)%24+2)
    }
    return i=>{
      const c=api.createCanvas(target,height)
      c.getContext('2d').drawCanvas(src,3+i%4,5,384,128)
      return c.data()
    }
  }
  const image=await api.loadImage(readFileSync(size===512?'out/avatar-512.png':'out/avatar.png'))
  assert.equal(image.width,size)
  return i=>{
    const c=api.createCanvas(target,target)
    const ctx=c.getContext('2d')
    const delta=i%5
    if (name.startsWith('pattern')) {
      const once=name==='patternOnce'
      const pattern=ctx.createPattern(image,once?'no-repeat':'repeat')
      const angle=name.startsWith('patternRotate')?0.2:0
      const scale=name==='patternDown'?0.3:1.5
      const a=Math.cos(angle)*scale,b=Math.sin(angle)*scale
      pattern.setTransform(name==='patternPlain'?{a:1,d:1,e:delta,f:-delta}:{a,b,c:-b,d:a,e:0.3+delta,f:0.7-delta})
      ctx.fillStyle=pattern
      ctx.fillRect(0,0,target,target)
    } else if (name==='overlay'||name==='fade') {
      ctx.fillStyle='#2468ac'
      ctx.fillRect(0,0,target,target)
      ctx.globalAlpha=[0.1,0.25,0.5,0.75,0.9][delta]
      ctx.drawImage(image,0,0,target,target)
    } else if (name==='sprites') {
      // 36 distinct 64px regions from a shared 8x8 sprite sheet.
      for(let j=0;j<36;j++) {
        const tile=(j*13+i)%64
        ctx.drawImage(image,(tile%8)*64,(tile>>3)*64,64,64,(j%6)*64,Math.floor(j/6)*64,64,64)
      }
    } else if (name==='subset') ctx.drawImage(image,10+delta,40,380,360,0,0,target,target)
    else {
      const x=name==='fractional'?0.3:0
      ctx.drawImage(image,x,x*2,target-delta,target-delta)
    }
    return c.data()
  }
}

if (engines.includes(process.argv[2])) {
  const api=await import(process.argv[2]==='bediz'?'bediz':'@napi-rs/canvas')
  const draw=await prepare(api,process.argv[3])
  for(let i=0;i<10;i++) draw(i)
  const cpu=process.cpuUsage(), start=performance.now()
  let bytes=0
  for(let i=0;i<frames;i++) bytes+=draw(i).length
  const fps=frames*1000/(performance.now()-start),used=process.cpuUsage(cpu)
  console.log(JSON.stringify({fps,bytes:bytes/frames,cpuMs:(used.user+used.system)/frames/1000,rss:process.resourceUsage().maxRSS/1024}))
} else {
  const results=[]
  for (const [name,[,size,height=size]] of Object.entries(cases)) {
    const runs=[]
    for(let i=0;i<5;i++){
      const row={}
      for (const engine of i%2?[...engines].reverse():engines) {
        const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine,name],{encoding:'utf8'})
        if(child.status!==0) throw Error(child.stderr)
        row[engine]=JSON.parse(child.stdout)
      }
      runs.push(row)
    }
    const median=engine=>Object.fromEntries(Object.keys(runs[0][engine]).map(k=>
      [k,runs.map(run=>run[engine][k]).sort((a,b)=>a-b)[2]]))
    const bediz=median('bediz'),napi=median('napi')
    const a=await prepare(await import('bediz'),name), b=await prepare(await import('@napi-rs/canvas'),name)
    let max=0,err=0,different=0
    const checks=name==='sprites'?64:name==='vector'?4:5
    for(let i=0;i<checks;i++){
      const left=a(i),right=b(i)
      assert.equal(left.length,size*height*4)
      assert.equal(left.length,right.length)
      for(let j=0;j<left.length;j++) {
        const d=Math.abs(left[j]-right[j])
        err+=d
        max=Math.max(max,d)
        if(d) different++
      }
    }
    const summary={name,bediz,napi,ratio:bediz.fps/napi.fps,mae:err/(checks*size*height*4),max,different}
    console.log(JSON.stringify(summary))
    results.push({summary,runs})
  }
  writeFileSync('out/draw-image-results.json',JSON.stringify(results,null,2))
}
