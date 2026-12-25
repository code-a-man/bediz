// Exercise every path even when an earlier AVA assertion fails in the same group.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = readFileSync('others/napi-rs-canvas/__test__/path2d-parse.spec.ts','utf8')
const inputs = []
for (const [,literal,box,sum,more,extra] of source.matchAll(/^    \['([^']*)', (null|\[.*?\]), (\d+)(?:, (null|\[.*?\]), (\d+))?\],$/gm)) {
  const d = JSON.parse('"'+literal.replaceAll('\\v','\\u000b')+'"')
  inputs.push({d, continued:false, box:JSON.parse(box), sum:Number(sum)})
  if (more) inputs.push({d, continued:true, box:JSON.parse(more), sum:Number(extra)})
}
assert.equal(inputs.length,149)

function draw(api, {d,continued}) {
  const ctx = api.createCanvas(64,64).getContext('2d')
  const p = new api.Path2D(d)
  if (continued) p.lineTo(63,63)
  ctx.lineWidth = 2
  ctx.stroke(p)
  if (!continued) ctx.fill(p)
  return ctx.getImageData(0,0,64,64).data
}

function ink(data) {
  let x0 = 64, y0 = 64, x1 = -1, y1 = -1, sum = 0
  for (let i = 0; i < 4096; i++) {
    const alpha = data[i*4+3]
    if (!alpha) continue
    sum += alpha
    x0 = Math.min(x0,i%64)
    y0 = Math.min(y0,i>>6)
    x1 = Math.max(x1,i%64)
    y1 = Math.max(y1,i>>6)
  }
  return {box:x1 < 0 ? null : [x0,y0,x1,y1], sum}
}

if (process.argv[2]) {
  const api = await import(process.argv[2] === 'bediz' ? 'bediz' : '@napi-rs/canvas')
  const samples = []
  for (let pass = 0; pass < 12; pass++) {
    const start = process.hrtime.bigint()
    for (const input of inputs) draw(api,input)
    if (pass >= 2) samples.push(Number(process.hrtime.bigint()-start)/1e6)
  }
  const cpu = process.cpuUsage()
  console.log(JSON.stringify({fps:inputs.length*10000/samples.reduce((a,b)=>a+b),
    cpu:(cpu.user+cpu.system)/1e6, rss:process.resourceUsage().maxRSS/1024, samples}))
} else {
  const runs = []
  for (let i = 0; i < 5; i++) {
    const row = {}
    for (const engine of i%2 ? ['napi','bediz'] : ['bediz','napi']) {
      const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),engine],{encoding:'utf8'})
      if (child.status !== 0) throw Error(child.stderr)
      row[engine] = JSON.parse(child.stdout)
    }
    runs.push(row)
  }
  const bediz = await import('bediz')
  const napi = await import('@napi-rs/canvas')
  const checks = inputs.map(({d,continued,box,sum}) => {
    const a = draw(bediz,{d,continued})
    const b = draw(napi,{d,continued})
    assert.deepEqual(ink(b),{box,sum})
    const got = ink(a)
    let error = 0
    for (let i = 3; i < a.length; i += 4) error += Math.abs(a[i]-b[i])
    return {d,continued,box,sum,got,error}
  })
  const stats = {
    boxes:checks.filter(r=>String(r.box)===String(r.got.box)).length,
    sums:checks.filter(r=>r.sum===r.got.sum).length,
    identical:checks.filter(r=>r.error===0).length,
    alphaMAE:checks.reduce((a,r)=>a+r.error,0)/(checks.length*4096),
  }
  console.log(stats)
  for (const engine of ['bediz','napi']) {
    console.log(engine,...['fps','cpu','rss'].map(k=>runs.map(r=>r[engine][k]).sort((a,b)=>a-b)[2]))
  }
  writeFileSync('out/svg-path-results.json', JSON.stringify({stats,runs,checks},null,2))
}
