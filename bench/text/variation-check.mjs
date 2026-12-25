// Called by variation-reference.py. Compare advances and rasterized outlines.
import assert from 'node:assert/strict'
import { createCanvas, GlobalFonts } from 'bediz'

const [, , source, reference, weight, ...samples] = process.argv
assert(GlobalFonts.registerFromPath(source, 'Variable'))
assert(GlobalFonts.registerFromPath(reference, 'Static'))

function draw(family, text) {
  const ctx = createCanvas(460, 96).getContext('2d')
  ctx.font = '48px ' + family
  if (family === 'Variable') ctx.fontVariationSettings = '"wght" ' + weight
  ctx.fillText(text, 8, 70)
  const pixels = ctx.getImageData(0, 0, 460, 96).data
  assert(pixels.some(Boolean))
  return { width: ctx.measureText(text).width, pixels }
}
for (const text of samples) {
  assert.deepEqual(draw('Variable', text), draw('Static', text), source + ' ' + weight + ' ' + text)
}
console.log(source, weight, samples.length, 'matched')
