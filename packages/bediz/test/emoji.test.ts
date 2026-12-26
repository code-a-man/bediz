import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { clearAllCache, createCanvas, GlobalFonts, setTextRenderer } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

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
