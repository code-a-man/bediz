import { createCanvas, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

async function pixels(bytes: Buffer) {
  const image = await loadImage(bytes)
  const ctx = createCanvas(image.width, image.height).getContext('2d')
  ctx.drawImage(image, 0, 0)
  return ctx.canvas.data()
}

test('interleaved streams keep call-time pixels and decode to the same pixels as a full encode', async () => {
  const c = createCanvas(533, 357)
  const ctx = c.getContext('2d')
  const image = ctx.createImageData(c.width, c.height)
  let seed = 37
  for (let i = 0; i < image.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    image.data[i] = seed >>> 24
  }
  ctx.putImageData(image, 0, 0)
  const jobs = [
    [c.encodeStream('png'), c.encodeSync('png')],
    [c.encodeStream('jpeg', 80), c.encodeSync('jpeg', 80)],
    [c.encodeStream('webp', 90), c.encodeSync('webp', 90)],
    [c.encodeStream('webp', 100), c.encodeSync('webp', 100)],
  ] as const
  c.width = 1
  await Promise.all(
    jobs.map(async ([stream, expected], index) => {
      const chunks: Buffer[] = []
      for await (const chunk of stream) {
        expect(chunk.length).toBeLessThanOrEqual(65536)
        chunks.push(chunk)
      }
      expect(chunks.length).toBeGreaterThan(1)
      if (index === 0) expect(chunks[0].toString('ascii', 12, 16)).toBe('IHDR')
      const actual = Buffer.concat(chunks)
      const result = await pixels(actual)
      expect(result.equals(await pixels(expected))).toBe(true)
    }),
  )
})

test('an idle or cancelled PNG stream leaves the worker available to other encodes', async () => {
  const c = createCanvas(600, 300)
  const reader = c.encodeStream().getReader()
  const { value } = await reader.read()
  expect(value?.length).toBe(33)
  expect(await c.encode('png')).toEqual(c.encodeSync('png'))
  await reader.cancel()
  expect((await reader.read()).done).toBe(true)
  const second = c.encodeStream().getReader()
  const pending = second.read()
  await second.cancel()
  expect((await pending).done).toBe(true)
})
