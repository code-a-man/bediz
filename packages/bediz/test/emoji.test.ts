import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { clearAllCache, createCanvas, GlobalFonts, setTextRenderer } from '@code-a-man/bediz'
import { expect, test } from 'vitest'
import { nativeTarget } from '../src/native/target.js'

const mac = process.platform === 'darwin'
const noto = join(process.env.BEDIZ_TEST_FONT_DIR ?? '/usr/share/fonts/truetype/noto', 'NotoColorEmoji.ttf')

test.skipIf(!mac && !existsSync(noto))('color emoji keep their own ink, spacing and advance', async () => {
  const key = mac ? undefined : GlobalFonts.registerFromPath(noto, 'EmojiTest')
  if (!mac) expect(key).toBeTruthy()
  const face = mac ? 'Apple Color Emoji' : 'EmojiTest'
  try {
    for (const mode of ['portable', 'system'] as const) {
      setTextRenderer(mode)
      const ctx = createCanvas(320, 96).getContext('2d')
      ctx.font = `48px "${face}"`
      ctx.fillStyle = 'black'
      for (const cluster of ['❤️', '🚀', '😀', '👩🏽‍💻', '🇹🇷']) {
        ctx.clearRect(0, 0, 320, 96)
        const metrics = ctx.measureText(cluster)
        expect(metrics.width).toBeCloseTo(mac ? 48 : 59.890625, 2)
        ctx.fillText(cluster, 4, 60)
        const pixels = ctx.getImageData(0, 0, 120, 96).data
        let colors = 0
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] && (pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2])) colors++
        }
        expect(colors).toBeGreaterThan(200)
      }
      ctx.font = `48px sans-serif, "${face}"`
      const width = ctx.measureText('A').width + ctx.measureText('🚀').width + ctx.measureText('B').width
      expect(ctx.measureText('A🚀B').width).toBeCloseTo(width)
      ctx.clearRect(0, 0, 320, 96)
      ctx.textAlign = 'center'
      ctx.translate(100, 0)
      ctx.globalAlpha = 0.5
      ctx.fillText('🚀', 0, 64, 24)
      const bytes = ctx.getImageData(0, 0, 320, 96).data
      const ink = bytes.filter((alpha, i) => i % 4 === 3 && !!alpha)
      expect(Math.max(...ink)).toBeLessThanOrEqual(128)
      expect(ink.length).toBeGreaterThan(100)
      expect(bytes.every((v, i) => !v || ((i >> 2) % 320 >= 88 && (i >> 2) % 320 < 112))).toBe(true)
      ctx.clearRect(-100, 0, 320, 96)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      ctx.fillText('🚀', 0, 64)
      ctx.fillStyle = 'red'
      ctx.fillRect(100, 1, 4, 4)
      const alpha = ctx.getImageData(60, 0, 80, 96).data.filter((_, i) => i % 4 === 3)
      expect(Math.max(...alpha)).toBeCloseTo(32, -1)
      expect(ctx.getImageData(202, 2, 1, 1).data[3]).toBeCloseTo(128, -1)
      const png = ctx.canvas.encodeSync('png')
      clearAllCache()
      expect(await ctx.canvas.encode('png')).toEqual(png)
    }
  } finally {
    setTextRenderer('portable')
    if (key) GlobalFonts.remove(key)
  }
})

test.skipIf(!mac && !existsSync(noto))(
  'bitmap-only RGBA reads preserve pixels and independent storage',
  () => {
    const key = mac ? undefined : GlobalFonts.registerFromPath(noto, 'EmojiReadback')
    try {
      const draw = (width: number, label: string) => {
        const ctx = createCanvas(width, 180).getContext('2d')
        ctx.font = mac ? '48px "Apple Color Emoji"' : '48px EmojiReadback'
        ctx.strokeText(label, 12, 88)
        ctx.fillText(label, 12, 88)
        return Buffer.from(ctx.getImageData(0, 0, 512, 180).data.buffer)
      }
      for (const text of ['😀🚀❤️👩🏽‍💻🇹🇷👍🏽', '🇹🇷', '1️⃣🦊', '😀🚀❤️👩🏽‍💻🇹🇷👍🏽']) {
        const full = draw(512, text)
        expect(full.some((byte) => byte > 0)).toBe(true)
        expect(full.equals(draw(513, text))).toBe(true)
        full.fill(255)
      }
    } finally {
      if (key) GlobalFonts.remove(key)
    }
  },
)

test.skipIf(process.platform !== 'linux' || !existsSync(noto))(
  'batched CBDT strikes match independent glyphs and reject mismatched cells',
  () => {
    const require = createRequire(import.meta.url)
    const { render } = require(`../dist/bediz.${nativeTarget()}.node`)
    const font = readFileSync(noto)
    const draw = (labels: string[], w: number, h: number, assets = [font]): Buffer => {
      const commands = labels.map((text) => ({ op: 'emoji', args: [], text }))
      const job = { w, h, commands, format: 'emoji', level: 6, filters: 248 }
      return render(Buffer.from(JSON.stringify(job)), assets)
    }
    const labels = ['😀', '🇹🇷', '👩🏽‍💻', '❤️', '👍🏽', '😀']
    const assets = [font]
    const separate = labels.map((label) => draw([label], 1, 1, assets))
    const w = assets[1].readUInt32BE(0)
    const h = assets[1].readUInt32BE(4)
    expect(draw(labels, w, h).equals(Buffer.concat(separate))).toBe(true)
    expect(draw(labels.slice(0, 2), w, h).equals(Buffer.concat(separate.slice(0, 2)))).toBe(true)
    expect(draw(labels, w - 1, h)).toHaveLength(0)
    expect(draw([...labels, 'ab'], w, h)).toHaveLength(0)
    expect(() => draw(Array(17).fill('😀'), w, h)).toThrow(/Invalid Bediz/)
  },
)

test.skipIf(!mac)('reused emoji boundaries still select the current bitmap size', () => {
  const text = '🇹🇷🚀👩🏽‍💻🚀'
  const draw = (size: number) => {
    const ctx = createCanvas(256, 80).getContext('2d')
    ctx.font = `${size}px "Apple Color Emoji"`
    ctx.fillText(text, 0, 64)
    return Buffer.from(ctx.getImageData(0, 0, 256, 80).data)
  }
  const small = draw(32)
  const large = draw(60)
  expect(large.equals(small)).toBe(false)
  expect(draw(32).equals(small)).toBe(true)
  clearAllCache()
  expect(draw(60).equals(large)).toBe(true)
})

test.skipIf(!mac)('native and scaled Apple emoji strikes match CoreText', () => {
  const require = createRequire(import.meta.url)
  const { render } = require(`../dist/bediz.${nativeTarget()}.node`)
  const draw = (labels: string[], size: number): Buffer => {
    const commands = labels.map((text) => ({ op: 'emoji', args: [], text }))
    const job = { w: size, h: size, commands, format: 'emoji', level: 6, filters: 248 }
    return render(Buffer.from(JSON.stringify(job)), [Buffer.alloc(1)])
  }
  expect(() => draw(Array(17).fill('😀'), 32)).toThrow(/Invalid Bediz/)
  expect(() => draw(Array(5).fill('😀'), 512)).toThrow(/Invalid Bediz/)
  for (const size of [32, 60, 64, 65]) {
    const labels = ['😀', '🚀', '🇹🇷', '👩🏽‍💻', '❤️', '🚀']
    const separate = labels.map((label) => draw([label], size))
    expect(draw(labels, size).equals(Buffer.concat(separate))).toBe(true)
    for (const text of ['😀', '🚀', '🇹🇷', '❤️', '👍🏽', '✌🏿', '👨🏻‍⚕️']) {
      // An extra presentation selector routes these equivalent sequences through CoreText.
      const reference = draw([`${text}\ufe0f`], size)
      expect(reference.length).toBe(4 * size * size)
      expect(draw([text], size).equals(reference)).toBe(true)
    }
  }
})
