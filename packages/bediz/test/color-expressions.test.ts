import { createCanvas } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('calculated channels and color mixes use the same bytes for fills and gradient stops', () => {
  const ctx = createCanvas(2, 1).getContext('2d')
  for (const [css, expected] of [
    ['rgb(from #123 calc(r + 10) g b)', [27, 34, 51, 255]],
    ['rgb(100% 0% 0% / calc(1 / 2))', [255, 0, 0, 128]],
    ['hsl(from red 180 s l)', [0, 255, 255, 255]],
    ['rgb(calc(255 - 50) 0 0)', [205, 0, 0, 255]],
    ['color-mix(in srgb, red, blue)', [128, 0, 128, 255]],
    ['color-mix(in srgb-linear, red, blue)', [188, 0, 188, 255]],
    ['color-mix(in display-p3, red, blue)', [128, 10, 145, 255]],
    ['color-mix(in hsl, red, blue)', [255, 0, 255, 255]],
    ['color-mix(in lab, red, blue)', [193, 0, 136, 255]],
    ['color-mix(in lch, red, blue)', [245, 0, 134, 255]],
    ['color-mix(in oklab, red, blue)', [140, 83, 162, 255]],
    ['color-mix(in oklch, red, blue)', [186, 0, 194, 255]],
    ['rgb(from rgb(5, 30, 80) b calc(g * 2) r)', [80, 60, 5, 255]],
    ['hsl(from lime calc(h + 120) s l)', [0, 0, 255, 255]],
    ['rgb(from #ff000080 r g b / calc(alpha / 2))', [255, 0, 0, 64]],
    ['color-mix(in srgb, rgb(0, 255, 0) 25%, #f00)', [191, 64, 0, 255]],
    ['color-mix(in hsl, transparent, blue)', [0, 0, 255, 128]],
  ] as const) {
    ctx.clearRect(0, 0, 2, 1)
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const gradient = ctx.createLinearGradient(0, 0, 2, 0)
    gradient.addColorStop(0, css)
    gradient.addColorStop(1, css)
    ctx.fillStyle = gradient
    ctx.fillRect(1, 0, 1, 1)
    expect([...ctx.getImageData(0, 0, 2, 1).data], css).toEqual([...expected, ...expected])
  }
})

test('invalid expressions retain the previous paint and reject gradient stops', () => {
  const ctx = createCanvas(1, 1).getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, 2, 0)
  ctx.fillStyle = '#123456'
  for (const css of [
    'color-mix(in lab, red 0%, blue 0%)',
    'color-mix(in hsl, red 101%, blue)',
    'color-mix(in unknown, red, blue)',
    'rgb(from green calc(r + missing) g b)',
    'rgb(calc(1px + 2px) 0 0)',
    'hsl(from red x s l)',
  ]) {
    ctx.fillStyle = css
    expect(ctx.fillStyle, css).toBe('#123456')
    expect(() => gradient.addColorStop(0.25, css), css).toThrow(
      expect.objectContaining({ name: 'SyntaxError' }),
    )
  }
})
