// Called by woff-reference.py. Exercise the public API, then expose the
// private native table data to FontTools only in this test process.
import assert from 'node:assert/strict'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { createCanvas, GlobalFonts } from 'bediz'

const [, , file, reference, output] = process.argv
const source = readFileSync(file)
const chunks = globSync('packages/bediz/dist/binding-*.cjs')
assert.equal(chunks.length, 1, 'Build the Node package before running the WOFF check')
const { job, render } = await import('../../' + chunks[0])
const unpack = (type, ...extra) => render(job(1, 1, [], [source, ...extra], type))
if (source.toString('ascii', 0, 4) === 'wOFF') {
  writeFileSync(output, unpack('woff'))
} else {
  const info = unpack('woff2Info')
  const start = info.readUInt32BE(0)
  const data = source.subarray(start, start + info.readUInt32BE(4))
  const tables = brotliDecompressSync(data, {maxOutputLength: info.readUInt32BE(8)})
  writeFileSync(output, unpack('woff2', tables))
}

async function draw(path) {
  const key = GlobalFonts.registerFromPath(path, 'TestWeb')
  assert(key, path)
  const canvas = createCanvas(660, 290)
  const ctx = canvas.getContext('2d')
  const widths = []
  const rows = ['AVATAR 09 XP', 'Çağrı İpek ŞÖğ', 'Ωμκι Жед', '😀水', 'AaŞΩЖ😀水', 'AV İlker']
  for (const [i,text] of rows.entries()) {
    ctx.font = (24+i)+'px TestWeb'
    widths.push(ctx.measureText(text).width)
    ctx.fillText(text, 5, 39+46*i)
    ctx.strokeText(text, 320, 39+46*i)
  }
  assert(GlobalFonts.remove(key))
  const png = canvas.encodeSync('png')
  assert(png.equals(await canvas.encode('png')))
  return {widths,png}
}
const a = await draw(file)
const b = await draw(reference)
assert.deepEqual(a.widths, b.widths)
assert(a.png.equals(b.png), file)
