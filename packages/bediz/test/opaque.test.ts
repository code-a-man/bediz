import { createCanvas, ImageData, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('opaque contexts keep their first alpha setting through resize and reset', () => {
  const c = createCanvas(9, 3)
  const ctx = c.getContext('2d', { alpha: false })
  expect(c.getContext('2d')?.getContextAttributes().alpha).toBe(false)
  ctx.fillStyle = '#ffffff80'
  ctx.fillRect(0, 0, 9, 3)
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([128, 128, 128, 255])
  c.width = 11
  expect([...ctx.getImageData(10, 2, 1, 1).data]).toEqual([0, 0, 0, 255])
  ctx.reset()
  expect([...ctx.getImageData(-1, 0, 2, 1).data]).toEqual([0, 0, 0, 0, 0, 0, 0, 255])
})

test('opaque clear honors transformed clips and ignores paint state', () => {
  const ctx = createCanvas(9, 3).getContext('2d', { alpha: false })
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 9, 3)
  ctx.translate(3, 1)
  ctx.rect(0, 0, 2, 1)
  ctx.clip()
  ctx.globalCompositeOperation = 'xor'
  ctx.globalAlpha = 0.2
  ctx.clearRect(0.5, 0, 2, 1)
  expect([...ctx.getImageData(3, 1, 3, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 255, 255, 0, 0, 255])
})

test('opaque bitmap writes preserve stored RGBA and async PNG snapshots', async () => {
  const c = createCanvas(2, 1)
  const ctx = c.getContext('2d', { alpha: false })
  const data = new Uint8ClampedArray([10, 20, 30, 0, 200, 100, 50, 128])
  ctx.putImageData(new ImageData(data, 2, 1), 0, 0)
  expect(ctx.getImageData(0, 0, 2, 1).data).toEqual(data)
  const pending = c.encode('png')
  ctx.clearRect(0, 0, 2, 1)
  const copy = createCanvas(2, 1).getContext('2d')
  copy.drawImage(await loadImage(await pending), 0, 0)
  expect([...copy.getImageData(0, 0, 2, 1).data]).toEqual([0, 0, 0, 0, 199, 100, 50, 128])
})

test('opaque low-alpha destination channels cannot carry into adjacent channels', () => {
  const input = new ImageData(new Uint8ClampedArray([254, 170, 123, 2]), 1, 1)
  for (const [mode, expected] of [
    ['destination-over', [255, 255, 250, 129]],
    ['overlay', [255, 213, 189, 129]],
    ['source-atop', [128, 86, 62, 255]],
    ['xor', [253, 212, 188, 255]],
  ] as const) {
    const ctx = createCanvas(1, 1).getContext('2d', { alpha: false })
    ctx.putImageData(input, 0, 0)
    ctx.globalCompositeOperation = mode
    ctx.fillStyle = '#ffffff80'
    ctx.fillRect(0, 0, 1, 1)
    expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual(expected)
  }
})

test('context options are read before setup and stay fixed after a resize', () => {
  const c = createCanvas(2, 1)
  const ctx = c.getContext('2d', {
    get alpha() {
      c.width = 5
      return false
    },
    desynchronized: true,
    willReadFrequently: true,
  })
  c.height = 3
  expect(c.getContext('2d', { alpha: true })).toBe(ctx)
  expect(ctx.getContextAttributes()).toEqual({
    alpha: false,
    colorSpace: 'srgb',
    colorType: 'unorm8',
    desynchronized: true,
    toneMapping: { mode: 'standard' },
    willReadFrequently: true,
  })
  expect([...ctx.getImageData(4, 2, 1, 1).data]).toEqual([0, 0, 0, 255])
  expect(() => Reflect.apply(c.getContext, c, ['2d', { willReadFrequently: 1 }])).toThrow(TypeError)
})

test('float16 contexts retain the requested format across resets and return half-float channels', () => {
  const canvas = createCanvas(3, 2)
  const ctx = canvas.getContext('2d', { colorType: 'float16' })
  ctx.fillStyle = '#ff0080'
  ctx.fillRect(0, 0, 1, 1)
  const data = canvas.data()
  expect(data.length).toBe(48)
  expect(data.readUInt16LE(0)).toBe(0x3c00)
  expect(data.readUInt16LE(4)).toBe(0x3804)
  expect(data.readUInt16LE(6)).toBe(0x3c00)
  expect(data.readUInt16LE(8)).toBe(0)
  canvas.width = 2
  ctx.reset()
  expect(canvas.getContext('2d').getContextAttributes().colorType).toBe('float16')
  expect(canvas.data()).toEqual(Buffer.alloc(32))
})

test('full RGBA readback owns its bytes and handles translucent tails', () => {
  for (const width of [1, 7, 8, 9, 17]) {
    const ctx = createCanvas(width, 1).getContext('2d')
    const img = ctx.createImageData(width, 1)
    img.data.fill(255)
    ctx.putImageData(img, 0, 0)
    const read = () => ctx.getImageData(0, 0, width, 1).data
    read().fill(0)
    expect(read()).toEqual(img.data)
    img.data.set([200, 20, 100, 128], width * 4 - 4)
    ctx.putImageData(img, 0, 0)
    expect([...read().slice(-4)]).toEqual([199, 20, 100, 128])
  }
})
