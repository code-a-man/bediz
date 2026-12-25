import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'
import { createCanvas, Canvas } from 'bediz'
import { PNG } from 'pngjs'

const require = createRequire(import.meta.url)
assert.equal(require('bediz').Canvas,Canvas)
for (let round=0;round<6;round++) {
  const module = require.resolve('bediz')
  const worker = new Worker(`
    const {createCanvas} = require(${JSON.stringify(module)})
    const c = createCanvas(12,12)
    c.getContext('2d').fillRect(1,1,10,10)
    c.encode('png').then(bytes=>require('node:worker_threads').parentPort.postMessage(bytes))
  `, {eval:true})
  const done = new Promise((resolve,reject)=>{
    let bytes
    worker.on('message',data=>{ bytes=Buffer.from(data) })
    worker.on('error',reject)
    worker.on('exit',code=>code ? reject(new Error('worker exit '+code)) : resolve(bytes))
  })
  const pending = []
  for (let i=0;i<32;i++) {
    const c=createCanvas(12,12)
    const ctx=c.getContext('2d')
    ctx.fillStyle='rgb('+i+',0,0)'
    ctx.fillRect(0,0,12,12)
    pending.push(c.encode('png'))
    c.width=2
  }
  global.gc()
  const results=await Promise.all(pending)
  for(const [i,bytes] of results.entries()) assert.equal(PNG.sync.read(bytes).data[0],i)
  assert.equal(PNG.sync.read(await done).data[55],255)
}
console.log('192 snapshots and six worker restarts passed')
