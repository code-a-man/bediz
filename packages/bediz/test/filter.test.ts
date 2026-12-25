import { createCanvas } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('filters keep the last valid string and restore the entire chain', () => {
  const ctx = createCanvas(8, 2).getContext('2d')
  expect(ctx.filter).toBe('none')
  ctx.filter = ' Invert(100%) opacity(.5) '
  ctx.save()
  ctx.filter = 'grayscale()'
  ctx.filter = 'opacity(-2)'
  expect(ctx.filter).toBe('grayscale()')
  ctx.restore()
  expect(ctx.filter).toBe(' Invert(100%) opacity(.5) ')
  ctx.fillStyle = 'blue'
  ctx.fillRect(0, 0, 4, 2)
  ctx.filter = 'none'
  ctx.fillRect(4, 0, 4, 2)
  expect([...ctx.getImageData(3, 0, 2, 1).data]).toEqual([255, 255, 0, 127, 0, 0, 255, 255])
  ctx.filter = 'blur(4px)'
  ctx.reset()
  expect(ctx.filter).toBe('none')
})

test('drop-shadow participates in later color filters and precedes the canvas shadow', () => {
  const ctx = createCanvas(48, 4).getContext('2d')
  ctx.filter = 'drop-shadow(red 8px 0) invert(1)'
  ctx.shadowOffsetX = 16
  ctx.shadowColor = 'blue'
  ctx.fillRect(0, 0, 4, 4)
  const pixel = (x: number) => [...ctx.getImageData(x, 1, 1, 1).data]
  expect(pixel(1)).toEqual([255, 255, 255, 255])
  expect(pixel(9)).toEqual([0, 255, 255, 255])
  expect(pixel(17)).toEqual([0, 0, 255, 255])
  expect(pixel(25)).toEqual([0, 0, 255, 255])
})

test('blur samples outside the clip and canvas, clear and putImageData bypass it', () => {
  const ctx = createCanvas(30, 20).getContext('2d')
  ctx.filter = 'blur(3px)'
  ctx.rect(1, 0, 8, 20)
  ctx.clip()
  ctx.fillRect(-20, 0, 20, 20)
  expect(ctx.getImageData(0, 10, 1, 1).data[3]).toBe(0)
  expect(ctx.getImageData(1, 10, 1, 1).data[3]).toBeGreaterThan(50)
  ctx.clearRect(1, 10, 1, 1)
  const d = ctx.createImageData(1, 1)
  d.data.fill(255)
  ctx.putImageData(d, 2, 10)
  expect([...ctx.getImageData(1, 10, 2, 1).data]).toEqual([0, 0, 0, 0, 255, 255, 255, 255])
})

test('a color-only filter uses the cropped image and leaves the source untouched', () => {
  const src = createCanvas(16, 4)
  const s = src.getContext('2d')
  s.fillStyle = 'red'
  s.fillRect(4, 0, 4, 4)
  s.fillStyle = 'blue'
  s.fillRect(8, 0, 4, 4)
  const ctx = createCanvas(12, 8).getContext('2d')
  ctx.filter = 'invert() opacity(.5)'
  ctx.rect(4, 0, 4, 8)
  ctx.clip()
  ctx.drawImage(src, 4, 0, 8, 4, 2, 2, 8, 4)
  expect([...ctx.getImageData(3, 3, 1, 1).data]).toEqual([0, 0, 0, 0])
  expect([...ctx.getImageData(5, 3, 2, 1).data]).toEqual([0, 255, 255, 127, 255, 255, 0, 127])
  expect([...s.getImageData(7, 2, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
})

test.skipIf(process.platform !== 'darwin' || !!process.env.DISABLE_SYSTEM_FONTS_LOAD)(
  'ic uses the public face of a Japanese or Korean font collection',
  () => {
    for (const [name, x] of [
      ['Hiragino Sans GB', 20],
      ['Hiragino Sans', 20],
      ['Apple SD Gothic Neo', 17],
    ] as const) {
      const ctx = createCanvas(40, 3).getContext('2d')
      ctx.font = `20px "${name}"`
      ctx.filter = 'drop-shadow(1ic 0 0 red)'
      ctx.fillRect(0, 0, 2, 2)
      expect(ctx.getImageData(x, 0, 1, 1).data[0]).toBe(255)
    }
  },
)
