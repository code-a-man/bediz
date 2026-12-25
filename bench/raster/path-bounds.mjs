// Query paired control and tight boxes. Include parsing on fresh paths,
// then isolate repeated queries on the same objects in separate processes.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const engines = ['bediz','napi']
const load = engine => import(engine === 'bediz' ? 'bediz' : '@napi-rs/canvas')
function shape(i) {
  const x = i % 53, y = i % 71
  switch (i % 4) {
    case 0: return `M${x} 3H145V${y+20}H12Z`
    case 1: return `M3 ${y}Q${x} 170 130 28T213 57`
    case 2: return `M-7 4C${x} -70 -50 130 80 ${y}S25 5 7 35Z`
    default: return `M${x} ${y}A40 25 30 1 1 68 77L12 6Z`
  }
}
function measure(Path2D,reuse) {
  const pool = reuse ? Array.from({length:256},(_,i)=>new Path2D(shape(i))) : []
  let sum = 0, start
  for (let i=0;i<22000;i++) {
    if (i===2000) start = process.hrtime.bigint()
    const path = reuse ? pool[i%256] : new Path2D(shape(i))
    const box = path.getBounds(), tight = path.computeTightBounds()
    sum += box[0]+box[1]+box[2]+box[3]+tight[0]+tight[1]+tight[2]+tight[3]
  }
  const elapsed = Number(process.hrtime.bigint()-start)
  assert(Number.isFinite(sum))
  const {user,system} = process.cpuUsage()
  return {pairs:Math.round(20000e9/elapsed),cpu:(user+system)/1e6,rss:process.resourceUsage().maxRSS/1024}
}

async function compare() {
  const apis = await Promise.all(engines.map(load))
  const stats = {}
  for (let i=0;i<1024;i++) {
    const kind = ['line','quad','cubic','arc'][i%4]
    const paths = apis.map(({Path2D})=>new Path2D(shape(i)))
    for (const mode of ['original','transformed']) {
      if (mode==='transformed') for (const p of paths) p.transform({a:-1,b:0.25,c:0.5,d:1.5,e:5,f:10})
      const s = stats[mode+'-'+kind] ??= {control:0,tight:0}
      for (const [key,op] of [['control','getBounds'],['tight','computeTightBounds']]) {
        const [a,b] = paths.map(p=>p[op]())
        for (let k=0;k<4;k++) s[key]=Math.max(s[key],Math.abs(a[k]-b[k]))
      }
    }
  }
  return stats
}

if (engines.includes(process.argv[2])) {
  console.log(JSON.stringify(measure((await load(process.argv[2])).Path2D,process.argv[3]==='repeat')))
} else {
  const stats=await compare()
  console.table(stats)
  for (const [key, {control,tight}] of Object.entries(stats)) {
    const arc = key.endsWith('-arc')
    assert(control <= (arc ? 0.05 : 0), key+' control')
    assert(tight <= (arc ? 0.03 : 0.00004), key+' tight')
  }
  const results={}
  for(const mode of ['fresh','repeat']) {
    const rows=results[mode]=[]
    for(let i=0;i<5;i++) {
      const row={}
      for(const name of i%2 ? [...engines].reverse() : engines) {
        const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name,mode],{encoding:'utf8'})
        assert.equal(child.status,0,child.stderr)
        row[name]=JSON.parse(child.stdout)
      }
      rows.push(row)
    }
    for(const name of engines) {
      const median=k=>rows.map(r=>r[name][k]).sort((a,b)=>a-b)[2]
      console.log(mode,name,...['pairs','cpu','rss'].map(median))
    }
  }
  writeFileSync('out/path-bounds-results.json',JSON.stringify({stats,results},null,2))
}
