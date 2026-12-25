// Verify PNG demultiplication separately from Canvas getImageData rounding.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'

const width = 257, height = 128
const pixels = new Uint8ClampedArray(width*height*4)
let i = 0
for (let a = 0; a <= 255; a++) {
  for (let v = 0; v <= a; v++) {
    const c = a ? Math.floor((255*v+Math.floor(a/2))/a) : 0
    assert.equal(Math.round(c*a/255), v)
    pixels.set([c,c,c,a], i)
    i += 4
  }
}

function compare(png) {
  const image = PNG.sync.read(png)
  assert.equal(image.width, width)
  assert.equal(image.height, height)
  let changed = 0, max = 0
  for (let j = 0; j < pixels.length; j += 4) {
    const [r,g,b,a] = image.data.subarray(j,j+4)
    assert(r === g && g === b && a === pixels[j+3])
    if (r !== pixels[j]) changed++
    max = Math.max(max, Math.abs(r-pixels[j]))
  }
  return {changed, max}
}

for (const name of ['bediz','@napi-rs/canvas']) {
  const {createCanvas, ImageData} = await import(name)
  const c = createCanvas(width,height)
  c.getContext('2d').putImageData(new ImageData(pixels.slice(), width, height), 0, 0)
  const diff = compare(c.encodeSync('png', {compressionLevel:1, filters:8}))
  console.log(name, diff)
  if (name === 'bediz') assert.equal(diff.changed, 0)
}
console.log('tiny-skia', compare(readFileSync('out/tiny-alpha.png')))
