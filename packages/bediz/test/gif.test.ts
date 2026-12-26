import { createCanvas, GifDisposal, GifEncoder, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('GIF frames retain local palettes, timing, offsets and disposal', () => {
  const encoder = new GifEncoder(6, 5, { repeat: 3 })
  const pixels = Uint8Array.of(0, 255, 0, 0, 255, 0, 0, 255)
  encoder.addFrame(pixels, 2, 1)
  encoder.addFrame(pixels, 2, 1, { left: 2, top: 4, delay: 125, disposal: GifDisposal.Previous })
  encoder.addFrame(pixels, 2, 1, { delay: 0, disposal: GifDisposal.Background, transparent: 1 })
  expect(encoder.frameCount).toBe(3)
  const bytes = encoder.finish()
  expect(bytes.subarray(0, 6).toString()).toBe('GIF89a')
  expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([6, 5])
  expect(bytes.readUInt16LE(bytes.indexOf('NETSCAPE2.0') + 13)).toBe(3)
  let offset = 38
  for (const [flags, delay, transparent, x, y] of [
    [5, 10, 0, 0, 0],
    [13, 12, 0, 2, 4],
    [9, 1, 1, 0, 0],
  ]) {
    expect([...bytes.subarray(offset, offset + 18)]).toEqual([
      0x21,
      0xf9,
      4,
      flags,
      delay,
      0,
      transparent,
      0,
      0x2c,
      x,
      0,
      y,
      0,
      2,
      0,
      1,
      0,
      0x80,
    ])
    expect([...bytes.subarray(offset + 18, offset + 24)]).toEqual([0, 255, 0, 255, 0, 0])
    offset += 25
    while (bytes[offset]) offset += 1 + bytes[offset]
    offset++
  }
  expect(bytes.subarray(offset)).toEqual(Buffer.from([0x3b]))
  expect(encoder.frameCount).toBe(0)
})

test('an animated GIF snapshots byte views and decodes to its first frame', async () => {
  const encoder = new GifEncoder(2, 1)
  const pixels = Uint8Array.of(17, 255, 0, 0, 255, 0, 0, 0, 0, 18).subarray(1, 9)
  encoder.addFrame(pixels, 2, 1)
  pixels.fill(255)
  encoder.addFrame(pixels, 2, 1)
  const image = await loadImage(encoder.finish())
  const c = createCanvas(2, 1).getContext('2d')
  c.drawImage(image, 0, 0)
  expect([...c.getImageData(0, 0, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
})

test('GIF completion and explicit resource management leave the encoder reusable', () => {
  const encoder = new GifEncoder(1, 1)
  const add = () => encoder.addFrame(Buffer.from([1, 2, 3, 255]), 1, 1)
  expect(() => encoder.finish()).toThrow(/no frames/)
  add()
  const bytes = encoder.finish()
  expect(bytes.readUInt16LE(35)).toBe(0)
  add()
  encoder.dispose()
  encoder.dispose()
  expect(encoder.frameCount).toBe(0)
  {
    using temp = encoder
    add()
    expect(temp.frameCount).toBe(1)
  }
  expect(encoder.frameCount).toBe(0)
  add()
  expect(encoder.finish()).toEqual(bytes)
})

test('invalid GIF frames cannot corrupt an existing animation', () => {
  const encoder = new GifEncoder(2, 1)
  const data = new Uint8Array(8)
  encoder.addFrame(data, 2, 1)
  expect(() => encoder.addFrame(data, 2, 2)).toThrow(/expected 16 bytes/)
  expect(() => encoder.addFrame(data, 65536, 1)).toThrow(/16 bits/)
  expect(() => Reflect.apply(encoder.addFrame, encoder, [data, 2, 1, { disposal: 3 }])).toThrow(/GifDisposal/)
  expect(() => Reflect.apply(encoder.addFrame, encoder, [new Uint8ClampedArray(8), 2, 1])).toThrow(
    /Uint8Array/,
  )
  expect(() => Reflect.apply(encoder.addFrame, encoder, [data, 2, 1, { delay: '100' }])).toThrow(
    /GifFrameConfig.delay/,
  )
  expect(encoder.frameCount).toBe(1)
  expect(encoder.finish().at(-1)).toBe(0x3b)
})

test('single-frame GIFs apply quality only when reducing a large palette', async () => {
  const canvas = createCanvas(32, 32)
  const ctx = canvas.getContext('2d')
  expect(canvas.encodeSync('gif', 1)).toEqual(canvas.encodeSync('gif', 30))
  const image = ctx.createImageData(32, 32)
  for (let i = 0; i < 1024; i++) {
    const x = i % 32
    const y = i >> 5
    image.data.set([x * 8, y * 8, ((x * y) % 32) * 8, 255], i * 4)
  }
  ctx.putImageData(image, 0, 0)
  const fast = canvas.encodeSync('gif', 30)
  const best = canvas.encodeSync('gif', 1)
  expect(best.equals(fast)).toBe(false)
  expect(await canvas.encode('gif', 0)).toEqual(best)
  expect(canvas.toBuffer('image/gif')).toEqual(fast)
  expect(canvas.encodeSync('gif')).toEqual(canvas.encodeSync('gif', 10))
  expect(canvas.toDataURL('image/gif', 0.01)).toBe(`data:image/gif;base64,${best.toString('base64')}`)
})
