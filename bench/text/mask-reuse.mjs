// Probe the rendering assumptions behind per-glyph mask caching.
// Compare each engine with itself. No cross-engine pixel equality is assumed.
import assert from 'node:assert/strict'

const font = process.env.BEDIZ_FONT_JA ?? '/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf'
const labels = ['田田', '日本語描画文字', 'カタカナ', '一二三四五六']
const offsets = [0.03, 0.10, 0.17, 0.25, 0.31]
const width = 560
const height = 130

function changedPixels(a, b) {
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3]) count++
  }
  return count
}

for (const engine of ['@napi-rs/canvas', 'bediz']) {
  const { createCanvas, GlobalFonts } = await import(engine)
  assert(GlobalFonts.registerFromPath(font, 'Probe'))
  function context() {
    const ctx = createCanvas(width, height).getContext('2d')
    ctx.font = '60px Probe'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 10
    ctx.strokeStyle = ctx.fillStyle = '#ff4057'
    return ctx
  }

  // Verify that splitting a label does not change glyph advances.
  const metrics = context()
  for (const text of labels) {
    let prefix = ''
    for (const glyph of text) {
      prefix += glyph
      assert.equal(metrics.measureText(glyph).width, 60)
      assert.equal(metrics.measureText(prefix).width, 60 * [...prefix].length)
    }
    for (const op of ['strokeText', 'fillText']) {
      const draw = (dx, split) => {
        const ctx = context()
        if (split) {
          let x = 20 + dx
          for (const glyph of text) {
            ctx[op](glyph, x, 85)
            x += 60
          }
        } else ctx[op](text, 20 + dx, 85)
        const data = ctx.getImageData(0, 0, width, height).data
        assert(data.some(v => v !== 0))
        return data
      }
      const baseline = draw(0, false)
      const split = changedPixels(baseline, draw(0, true))
      const shifted = offsets.map(dx => [dx, changedPixels(baseline, draw(dx, false))])
      console.log(JSON.stringify({ engine, text, op, split, shifted }))
    }
  }
}
