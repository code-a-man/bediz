// Exercise PathKit geometry and force rasterization before stopping the clock.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const load = engine => import(engine==='bediz' ? 'bediz' : '@napi-rs/canvas')
const shapes = {
  rect:'M14 10H146V86H14Z',
  polygon:'M12 30L39 12L120 16L144 62L72 84L18 70Z',
  open:'M10 28H55V62H88M110 15L140 46L112 84',
  quad:'M12 62Q44 -32 78 50T148 40',
  cubic:'M12 70C12 5 145 5 145 70',
  arc:'M20 60A60 40 0 0 1 140 60',
}
const effects=['dash','trim','round','stroke']
const cases=Object.keys(shapes).flatMap(shape=>effects.flatMap(op=>
  Array.from({length:12},(_,i)=>({shape,op,i}))))
const width=160, height=96

function draw(api,{shape,op,i}) {
  const path = new api.Path2D(shapes[shape])
  switch(op) {
    case 'dash': path.dash(6+i,4+i%3,i-6); break
    case 'trim': path.trim(0.1+i/40,0.6+i/40,i%2===1); break
    case 'round': path.round(2+i); break
    case 'stroke': path.stroke({width:2+i,join:i%3,cap:Math.floor(i/3)%3}); break
  }
  const c=api.createCanvas(width,height)
  const ctx=c.getContext('2d')
  if(op==='stroke') ctx.fill(path)
  else {
    ctx.lineWidth=3
    ctx.stroke(path)
  }
  return ctx.getImageData(0,0,width,height).data
}

function measure(api) {
  let sum=0, start
  for(let n=0;n<6;n++) {
    if(n===1) start=process.hrtime.bigint()
    for (const input of cases) sum+=draw(api,input)[(width*height/2+width/2)*4+3]
  }
  const ns=Number(process.hrtime.bigint()-start)
  const {user,system}=process.cpuUsage()
  return {fps:Math.round(cases.length*5e9/ns),cpu:(user+system)/1e6,rss:process.resourceUsage().maxRSS/1024,sum}
}

async function compare() {
  const apis=await Promise.all(['bediz','napi'].map(load))
  const stats={}
  for(const input of cases) {
    const [a,b]=apis.map(api=>draw(api,input))
    const s=stats[input.op+'-'+input.shape]??={total:0,max:0,large:0,identical:0}
    let delta=0, inkA=0, inkB=0
    for(let i=3;i<a.length;i+=4) {
      const d=Math.abs(a[i]-b[i])
      delta+=d
      inkA+=a[i]
      inkB+=b[i]
      if(d>32) s.large++
      s.max=Math.max(s.max,d)
    }
    assert(inkA>0 && inkB>0,JSON.stringify(input))
    if(!delta) s.identical++
    s.total+=delta
  }
  return stats
}

if (process.argv[2]) console.log(JSON.stringify(measure(await load(process.argv[2]))))
else {
  const stats=await compare()
  console.table(stats)
  const rows=[]
  for(let i=0;i<5;i++) {
    const row={}
    for(const name of i%2 ? ['napi','bediz'] : ['bediz','napi']) {
      const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{encoding:'utf8'})
      assert.equal(child.status,0,child.stderr)
      row[name]=JSON.parse(child.stdout)
    }
    rows.push(row)
  }
  for(const name of ['bediz','napi']) {
    const median=k=>rows.map(r=>r[name][k]).sort((a,b)=>a-b)[2]
    console.log(name,...['fps','cpu','rss'].map(median))
  }
  writeFileSync('out/path-effects-results.json',JSON.stringify({stats,rows},null,2))
}
