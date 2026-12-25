import { createCanvas, GlobalFonts } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('shadow state is saved, restored and validated', () => {
  const ctx = createCanvas(20, 4).getContext('2d')
  expect(ctx.shadowColor).toBe('rgba(0, 0, 0, 0)')
  ctx.shadowColor = '#aabbcc88'
  ctx.shadowBlur = 5
  ctx.shadowOffsetX = -1.1
  ctx.shadowOffsetY = 2
  ctx.save()
  ctx.shadowColor = 'red'
  ctx.shadowColor = 'invalid'
  ctx.shadowBlur = -1
  ctx.shadowOffsetY = Number.POSITIVE_INFINITY
  expect(ctx.shadowColor).toBe('#ff0000')
  expect(ctx.shadowBlur).toBe(5)
  expect(ctx.shadowOffsetY).toBe(2)
  ctx.shadowBlur = 0
  ctx.restore()
  expect(ctx.shadowColor).toBe('rgba(170, 187, 204, 0.533)')
  expect(ctx.shadowBlur).toBe(5)
  expect(ctx.shadowOffsetX).toBe(Math.fround(-1.1))
})

test('shadow samples the source alpha once and respects restore, clear and pixel writes', () => {
  const ctx = createCanvas(24, 4).getContext('2d')
  ctx.shadowColor = 'blue'
  ctx.shadowOffsetX = 6
  ctx.save()
  ctx.shadowColor = 'transparent'
  ctx.fillRect(0, 0, 3, 1)
  ctx.restore()
  ctx.globalAlpha = 0.5
  ctx.fillStyle = '#ff000080'
  ctx.fillRect(0, 1, 3, 1)
  ctx.clearRect(0, 1, 3, 1)
  const pixel = ctx.createImageData(1, 1)
  pixel.data.fill(255)
  ctx.putImageData(pixel, 0, 2)
  expect([...ctx.getImageData(6, 0, 1, 3).data]).toEqual([0, 0, 0, 0, 0, 0, 255, 64, 0, 0, 0, 0])
})

test('a registered font without an alias casts a glyph-shaped shadow', () => {
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf')).toBeTruthy()
  expect(GlobalFonts.has('Space Grotesk')).toBe(true)
  const ctx = createCanvas(100, 50).getContext('2d')
  ctx.font = '32px Space Grotesk'
  ctx.shadowColor = 'blue'
  ctx.shadowOffsetX = 50
  ctx.fillText('O', 5, 36)
  const pixels = ctx.getImageData(0, 0, 100, 50).data
  let ink = 0
  for (let y = 0; y < 50; y++) {
    for (let x = 0; x < 50; x++) {
      const i = 4 * (y * 100 + x)
      ink += pixels[i + 3]
      expect(pixels[i + 203]).toBe(pixels[i + 3])
      if (pixels[i + 3]) expect(pixels[i + 202]).toBe(255)
    }
  }
  expect(ink).toBeGreaterThan(0)
})
