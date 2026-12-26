// Reproduce defects from the deep comparison using only Bediz and the public API.
// The IDs identify the original cases. Some probes simplify the scene to isolate the defect.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { PNG } from 'pngjs'

const api = createRequire(import.meta.url)('bediz')
const results = []
function check(id, expected, observed, pass) {
  results.push({ id, expected, observed, pass })
}
function context(width, height, settings) {
  return api.createCanvas(width, height).getContext('2d', settings)
}
function png(ctx) {
  return PNG.sync.read(ctx.canvas.encodeSync('png')).data
}

// Clipping the source and compensating the destination should preserve the same
// thin vector feature. Compare presence rather than pixel counts or edge weights.
const source = context(8, 8)
source.antialias = 'none'
source.fillRect(1, 1, .25, 3)
for (const quality of ['low', 'medium', 'high']) {
  function ink(args) {
    const ctx = context(32, 32)
    ctx.imageSmoothingQuality = quality
    ctx.drawCanvas(source.canvas, ...args)
    return png(ctx).filter((v, i) => i % 4 === 3 && v > 0).length
  }
  for (const [size, canonical, variant] of [
    ['outside', [0, 0, 6, 6, 6, 6, 18, 18], [-2, -2, 8, 8, 0, 0, 24, 24]],
    ['negative', [4, 8, 16, 12], [20, 20, -16, -12]],
  ]) {
    const control = ink(canonical)
    const actual = ink(variant)
    check('drawCanvas/' + size + '/' + quality, 'visible in both', { control, actual }, control > 0 && actual > 0)
  }
}

// The registered face supports both forms. Measure from the same left-aligned origin.
const face = readFileSync(new URL('../../assets/SpaceGrotesk-Bold.ttf', import.meta.url))
const key = api.GlobalFonts.register(face, 'QualityAudit')
if (!key) throw new Error('Could not register the audit face')
const previous = api.getTextRenderer()
try {
  for (const mode of ['portable', 'system']) {
    api.setTextRenderer(mode)
    function accent(sample) {
      const ctx = context(48, 48)
      ctx.font = 'bold 24px QualityAudit'
      ctx.lang = 'en'
      const right = ctx.measureText(sample).actualBoundingBoxRight
      ctx.fillText(sample, 8, 32)
      const bytes = png(ctx)
      let edge = -1
      for (let i = 3; i < bytes.length; i += 4) {
        if (bytes[i] > 4) edge = Math.max(edge, (i >> 2) % 48 + 1 - 8)
      }
      return { right, edge }
    }
    const sample = 'e\u0301'
    const composed = accent(sample.normalize('NFC'))
    const combining = accent(sample)
    for (const [field, group] of [['right', 'metrics'], ['edge', 'text']]) {
      const a = composed[field], b = combining[field]
      check(group + '/' + mode + '/' + sample, 'right edges within 1 px', { composed: a, combining: b },
        a > 0 && b > 0 && Math.abs(a - b) <= 1)
    }
  }
} finally {
  api.setTextRenderer(previous)
  api.GlobalFonts.remove(key)
}

// Same-space opaque CSS input should survive P3 storage and PNG export.
for (const components of ['1 0 0', '0 1 0', '1 .5 .1']) {
  const ctx = context(1, 1, { colorSpace: 'display-p3' })
  const color = 'color(display-p3 ' + components + ')'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const expected = [...components.split(' ').map(v => Math.round(255 * Number(v))), 255]
  const actual = [...png(ctx)]
  check('profile/display-p3/' + color, expected, actual, expected.every((v, i) => Math.abs(v - actual[i]) <= 1))
}

// A brightness filter multiplying all channels equally cannot turn red-dominant
// input green. The identity setting also guards against overflow at low alpha.
const settings = { colorType: 'float16' }
const src = context(1, 1, { ...settings, alpha: false })
const pixel = src.createImageData(1, 1, { pixelFormat: 'rgba-float32' })
pixel.data.set([.87, .49, .131, .25])
src.putImageData(pixel, 0, 0)
function filtered(filter) {
  const dst = context(1, 1, settings)
  dst.filter = filter
  dst.drawImage(src.canvas, 0, 0)
  return [...png(dst)]
}
const plain = filtered('none')
const identity = filtered('brightness(100%)')
const dim = filtered('brightness(75%)')
check('float/false/filter', 'identity within 2 levels and no channel reversal', { plain, identity, dim },
  plain.every((v, i) => Math.abs(v - identity[i]) <= 2) && dim[0] >= dim[1] && dim[1] >= dim[2])

mkdirSync('out', { recursive: true })
const file = 'out/compatibility-quality.json'
writeFileSync(file, JSON.stringify(results, null, 2) + '\n')
const failures = results.filter(t => !t.pass)
console.log(results.length, 'checks,', failures.length, 'failures in', file)
if (process.argv.includes('--strict') && failures.length) process.exitCode = 1
