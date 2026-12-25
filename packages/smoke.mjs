// Run from a clean directory containing only the installed package.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createCanvas, DOMMatrix, loadImage } from '@code-a-man/bediz'

const require = createRequire(import.meta.url)
const root = dirname(dirname(require.resolve('@code-a-man/bediz')))
const read = file => readFileSync(join(root, file), 'utf8')
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.scripts, undefined)
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
assert.equal(manifest.publishConfig.tag, 'latest')
assert.equal(manifest.license, 'MPL-2.0')
assert.ok(read('LICENSE').startsWith('Mozilla Public License Version 2.0'))
assert.ok(read('NOTICE').includes('Bediz contributors'))
for (const file of [
  'native/workspace.blood',
  'native/package.lock',
  'native/src/canvas/canvas.blood',
  'native/src/examples/surface.blood',
  'native/bindings/node/addon.blood',
  'native/bindings/node/build.sh',
  'native/bindings/node/codecs.c',
  'native/bindings/node/system_font.c',
  'vendor/LICENSE',
  'vendor/geometry.LICENSE',
  'vendor/color-name.LICENSE',
  'vendor/atan.LICENSE',
  'vendor/blood/LICENSE',
  'vendor/blood/THIRD-PARTY-NOTICES.md',
  'vendor/blood/UNICODE-LICENSE.txt',
]) {
  assert.ok(read(file).trim().length > 0, `Empty package file: ${file}`)
}
// Keep the emitted source labels navigable in the installed package.
for (const [bundle, source] of [
  ['index', 'src/index.ts'],
  ['binding', 'src/native/binding.ts'],
  ['worker', 'src/worker.ts'],
]) {
  assert.ok(read(`dist/${bundle}.cjs`).includes(`// ${source}\n`), `Missing source label for ${bundle}`)
  assert.ok(read(source).length > 0)
}
assert.equal(require('@code-a-man/bediz').createCanvas, createCanvas)
assert.equal(new DOMMatrix().translate(3, 4).e, 3)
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
