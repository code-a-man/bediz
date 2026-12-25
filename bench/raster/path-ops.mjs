// Time the public operation, draw and synchronous read together. Both packages
// build fresh paths, since Bediz can defer path evaluation until a query.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'

const load = name => import(name === 'bediz' ? 'bediz' : '@napi-rs/canvas')
const shapes = {
  rect: ['M5 9H60V43H5Z', 'M24 20H72V56H24Z'],
  polygon: ['M35 4L64 56L4 56Z', 'M2 14H74L38 62Z'],
  cubic: ['M5 50C5 2 66 3 69 50Z', 'M10 17C20 63 60 64 76 17Z'],
  circles: ['M6 32a24 24 0 1 1 48 0a24 24 0 1 1 -48 0Z','M26 32a22 22 0 1 1 44 0a22 22 0 1 1 -44 0Z'],
}
const cases = Object.keys(shapes).flatMap(shape =>
  Array.from({length:5},(_,op)=>Array.from({length:8},(_,i)=>({shape,op,i}))).flat())
const width=80, height=64
function paths(api,{shape,i}) {
  const [a,b]=shapes[shape].map(d=>new api.Path2D(d))
  b.transform({a:1,b:0,c:0,d:1,e:i-4,f:i%3-1})
  return [a,b]
}
function draw(api,input) {
  const [a,b]=paths(api,input)
  const p=a.op(b,input.op)
  const ctx=api.createCanvas(width,height).getContext('2d')
  ctx.fill(p,'evenodd')
  return ctx.getImageData(0,0,width,height).data
}

function measure(api) {
  let sum=0,start
  for(let n=0;n<5;n++) {
    if(n===1) start=process.hrtime.bigint()
    for(const input of cases) sum+=draw(api,input)[(width*32+24)*4+3]
  }
  const ns=Number(process.hrtime.bigint()-start)
  const {user,system}=process.cpuUsage()
  return {fps:Math.round(cases.length*4e9/ns),cpu:(user+system)/1e6,rss:process.resourceUsage().maxRSS/1024,sum}
}

// Check the Boolean truth table on the original operands, independently
// of contour direction and of either rasterizer's edge antialiasing.
function checkGeometry({Path2D}) {
  let seed=771123
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)
  const coord=()=>2+Math.floor(random()*60)
  const point=()=>coord()+' '+coord()
  function make(type) {
    if(type==='circle') {
      const x=13+coord()%38, y=13+coord()%38, r=7+coord()%12
      return `M${x-r} ${y}a${r} ${r} 0 1 1 ${2*r} 0a${r} ${r} 0 1 1 ${-2*r} 0Z`
    }
    let d='M'+point()
    for(let i=0;i<(type==='polygon'?5:2);i++)
      d+=type==='polygon'?'L'+point():`C${point()} ${point()} ${point()}`
    return d+'Z'
  }
  let count=0
  for(const type of ['polygon','circle','cubic']) {
    for(let i=0;i<600;i++) {
      const a=new Path2D(make(type)), b=new Path2D(make(type)), op=i%5
      const result=new Path2D(a).op(b,op)
      for(let j=0;j<16;j++) {
        const x=random()*64, y=random()*64
        const u=a.isPointInPath(x,y), v=b.isPointInPath(x,y)
        const expected=[u&&!v,u&&v,u||v,u!==v,!u&&v][op]
        assert.equal(result.isPointInPath(x,y,result.getFillType()),expected,`${type} ${i} at ${x}, ${y}`)
        count++
      }
    }
  }
  return count
}

async function compare() {
  const [bediz,napi]=await Promise.all(['bediz','napi'].map(load))
  for(const name of Object.getOwnPropertyNames(napi.Path2D.prototype))
    assert.equal(typeof bediz.Path2D.prototype[name],'function',name)
  for(const name of ['PathOp','FillType','StrokeJoin','StrokeCap'])
    assert.deepEqual(bediz[name],napi[name])
  const stats={}
  for(const input of cases) {
    const [a,b]=[bediz,napi].map(api=>draw(api,input))
    const s=stats[input.shape]??={total:0,max:0,large:0,identical:0}
    let delta=0,inkA=0,inkB=0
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
  const queries=checkGeometry(await load('bediz'))
  console.log(queries,'point queries passed')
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
  writeFileSync('out/path-ops-results.json',JSON.stringify({queries,stats,rows},null,2))
}
