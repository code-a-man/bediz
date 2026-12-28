// Run from a clean directory containing the installed Bediz packages.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { createCanvas, DOMMatrix, loadImage, LottieAnimation } from '@code-a-man/bediz'
import * as compat from '@code-a-man/bediz/node-canvas'

const require = createRequire(import.meta.url)
const root = dirname(dirname(require.resolve('@code-a-man/bediz')))
const read = file => readFileSync(join(root, file), 'utf8')
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.scripts, undefined)
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
const local = process.argv.includes('--local')
const embedded = readdirSync(join(root, 'dist')).filter(name => name.endsWith('.node'))
let native = root
let platform = manifest
if (local) {
  assert.equal(manifest.private, true)
  assert.equal(manifest.publishConfig, undefined)
  assert.equal(manifest.optionalDependencies, undefined)
  assert.equal(embedded.length, 1)
} else {
  assert.equal(manifest.private, undefined)
  assert.equal(manifest.publishConfig.tag, 'latest')
  assert.equal(embedded.length, 0)
  assert.equal(Object.keys(manifest.optionalDependencies).length, 7)
  for (const version of Object.values(manifest.optionalDependencies)) assert.equal(version, manifest.version)
  const libc = process.platform === 'linux' ? (process.report.getReport().header.glibcVersionRuntime ? '-gnu' : '-musl') : ''
  const name = `${manifest.name}-${process.platform}-${process.arch}${libc}`
  assert.equal(manifest.optionalDependencies[name], manifest.version)
  const fromMain = createRequire(join(root, 'package.json'))
  native = dirname(fromMain.resolve(name))
  platform = fromMain(name + '/package.json')
  assert.equal(platform.name, name)
  assert.equal(platform.version, manifest.version)
  assert.equal(platform.scripts, undefined)
  assert.equal(platform.license, manifest.license)
  assert.deepEqual(readdirSync(native).filter(file => file.endsWith('.node')), [platform.main])
}
assert.deepEqual(platform.os, [process.platform])
assert.deepEqual(platform.cpu, [process.arch])
if (process.platform === 'linux') {
  assert.ok(readFileSync(join(native, 'vendor/harfbuzz.LICENSE'), 'utf8').includes('HarfBuzz'))
  assert.deepEqual(platform.libc, [process.report.getReport().header.glibcVersionRuntime ? 'glibc' : 'musl'])
}
assert.equal(manifest.license, 'MPL-2.0')
for (const dir of new Set([root, native])) {
  assert.ok(readFileSync(join(dir, 'LICENSE'), 'utf8').startsWith('Mozilla Public License Version 2.0'))
  assert.ok(readFileSync(join(dir, 'NOTICE'), 'utf8').includes('/tree/v' + manifest.version))
  assert.ok(!readdirSync(dir).some(file => ['src', 'native', 'test', 'bench'].includes(file)))
}
for (const file of ['LICENSE', 'geometry.LICENSE', 'color-name.LICENSE']) {
  assert.ok(read('vendor/' + file).trim())
}
for (const file of ['atan.LICENSE', 'libavif.LICENSE', 'libaom.LICENSE', 'blood/LICENSE',
  'blood/THIRD-PARTY-NOTICES.md', 'blood/UNICODE-LICENSE.txt']) {
  assert.ok(readFileSync(join(native, 'vendor', file), 'utf8').trim())
}
assert.ok(read('dist/index.cjs').includes('// src/index.ts'))
assert.equal(require('@code-a-man/bediz').createCanvas, createCanvas)
assert.equal(require('@code-a-man/bediz/node-canvas').createCanvas, compat.createCanvas)
assert.equal((await import('@code-a-man/bediz/node-canvas.js')).createCanvas, compat.createCanvas)
assert.equal(compat.GlobalFonts, require('@code-a-man/bediz').GlobalFonts)
const legacy = compat.createCanvas(8, 4)
legacy.getContext('2d').fillRect(0, 0, 8, 4)
assert.deepEqual(await buffer(legacy.createPNGStream()), legacy.toBuffer('image/png'))
assert.equal((await loadImage(await buffer(legacy.createJPEGStream()))).width, 8)
assert.equal(new DOMMatrix().translate(3, 4).e, 3)
assert.equal(require('@code-a-man/bediz').LottieAnimation, LottieAnimation)
const animation = LottieAnimation.loadFromData(JSON.stringify({
  w: 4, h: 4, ip: 0, op: 10, fr: 10,
  layers: [{ ty: 1, ip: 0, op: 10, sw: 4, sh: 4, sc: '#ff0000' }],
}))
const target = createCanvas(4, 4).getContext('2d')
animation.seek(0.5)
animation.render(target)
assert.deepEqual([...target.getImageData(1, 1, 1, 1).data], [255, 0, 0, 255])
const canvas = createCanvas(48, 26)
const ctx = canvas.getContext('2d')
ctx.fillStyle = '#ff0000'
ctx.fillRect(0, 0, canvas.width, canvas.height)
for (const format of ['png', 'jpeg', 'avif', 'webp', 'gif']) {
  const bytes = await canvas.encode(format, 80)
  assert.deepEqual(bytes, canvas.encodeSync(format, 80))
  const img = await loadImage(bytes)
  assert.deepEqual([img.width, img.height], [48, 26])
}
const half = createCanvas(513, 259).getContext('2d', { colorType: 'float16' })
const pixel = half.createImageData(1, 1, { pixelFormat: 'rgba-float32' })
pixel.data.set([0.125, 0.5, 0.875, 1])
half.putImageData(pixel, 0, 0)
assert.deepEqual(half.getImageData(0, 0, 1, 1, { pixelFormat: 'rgba-float32' }).data, pixel.data)
for (const format of ['png', 'jpeg', 'webp']) {
  const parts = []
  for await (const part of half.canvas.encodeStream(format)) parts.push(part)
  assert.ok(parts.length > 1)
  const img = await loadImage(Buffer.concat(parts))
  assert.deepEqual([img.width, img.height], [513, 259])
}
