import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import {readFileSync} from 'node:fs'
export function diff(id,ref='napi-rs-canvas'){
  const read=key=>PNG.sync.read(readFileSync('out/'+key+'.png'))
  const a=read(ref),b=read(id)
  if(a.width!==b.width||a.height!==b.height) throw Error(id+' dimensions '+b.width+'x'+b.height)
  let changed=0,sum=0,large=0
  for(let i=0;i<a.data.length;i+=4){
    let max=0
    for(let j=0;j<4;j++){
      const delta=Math.abs(a.data[i+j]-b.data[i+j])
      sum+=delta;max=Math.max(max,delta)
    }
    if(max>0) changed++
    if(max>32) large++
  }
  const n=a.width*a.height
  return {mae:+(sum/n/4).toFixed(3),changed:+(100*changed/n).toFixed(2),large:+(100*large/n).toFixed(2)}
}

// Decode with a single reader and compare opaque RGB to the uncompressed input.
export async function rgbError(napi, output, src) {
  const image = await napi.loadImage(output)
  assert.deepEqual([image.width, image.height], [src.width, src.height])
  const ctx = napi.createCanvas(src.width, src.height).getContext('2d')
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, src.width, src.height)
  let sum = 0, squared = 0
  for (let i = 0; i < data.length; i++) {
    if (i % 4 === 3) {
      assert.equal(data[i], 255)
      continue
    }
    const delta = data[i] - src.data[i]
    sum += Math.abs(delta)
    squared += delta * delta
  }
  const n = src.width * src.height * 3
  assert(sum / n < 20)
  return { mae: sum / n, psnr: squared ? 10 * Math.log10(255 * 255 * n / squared) : null }
}
