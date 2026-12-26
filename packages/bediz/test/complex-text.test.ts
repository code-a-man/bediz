import { existsSync, readFileSync } from 'node:fs'
import { createCanvas, GlobalFonts, setTextRenderer } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

const mac = process.platform === 'darwin'
const arabic = mac ? '/System/Library/Fonts/GeezaPro.ttc' : '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
const indic = mac
  ? '/System/Library/Fonts/Kohinoor.ttc'
  : `${process.env.BEDIZ_TEST_FONT_DIR ?? '/usr/share/fonts/truetype/noto'}/NotoSansDevanagari-Regular.ttf`

afterEach(() => {
  GlobalFonts.removeAll()
  setTextRenderer('portable')
})

function context(path: string) {
  expect(GlobalFonts.register(readFileSync(path), 'LayoutTest')).toBeTruthy()
  const ctx = createCanvas(480, 96).getContext('2d')
  ctx.font = '48px LayoutTest, "Times New Roman"'
  ctx.lang = path === arabic ? 'ar' : 'hi'
  return ctx
}

test('decomposed accents share the bounds, spacing and ink of the composed glyph', () => {
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Accents')).toBeTruthy()
  for (const mode of ['portable', 'system'] as const) {
    setTextRenderer(mode)
    const ctx = createCanvas(128, 48).getContext('2d')
    ctx.font = 'bold 24px Accents'
    ctx.letterSpacing = '2px'
    const sample = (text: string) => {
      const m = ctx.measureText(text)
      ctx.clearRect(0, 0, 128, 48)
      ctx.fillText(text, 8, 32)
      return [m.width, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, ctx.canvas.encodeSync('png')]
    }
    expect(sample('e\u0301')).toEqual(sample('é'))
    expect(sample('I\u0307 e\u0301e\u0301')).toEqual(sample('İ éé'))
  }
})

test.skipIf(!existsSync(arabic))(
  'Arabic marks add ink without breaking joins or advancing the pen',
  async () => {
    const plain = 'العربية'
    const marked = 'العَرَبِيَّة'
    for (const mode of ['portable', 'system'] as const) {
      setTextRenderer(mode)
      const ctx = context(arabic)
      const width = ctx.measureText(plain).width
      expect(ctx.measureText(marked).width).toBeCloseTo(width, 3)
      if (mac) expect(width).toBeCloseTo(109.085, 2)
      const ink = (text: string) => {
        ctx.clearRect(0, 0, 480, 96)
        ctx.fillText(text, 4, 68)
        return ctx.canvas.data().filter((v, i) => i % 4 === 3 && v > 0).length
      }
      expect(ink(marked)).toBeGreaterThan(ink(plain))
      ink(marked)
      expect(await ctx.canvas.encode('png')).toEqual(ctx.canvas.encodeSync('png'))
    }
  },
)

test.skipIf(!existsSync(arabic))(
  'mixed Arabic, digits and Latin follow paragraph direction across font runs',
  () => {
    const ctx = context(arabic)
    ctx.textAlign = 'left'
    const mixed = 'العربية 123 ABC'
    if (mac) expect(ctx.measureText(mixed).width).toBeCloseTo(309.727, 2)
    for (const direction of ['ltr', 'rtl'] as const) {
      ctx.direction = direction
      const first = direction === 'ltr' ? '123' : 'ABC'
      const w = Math.floor(ctx.measureText(first).width)
      const left = (text: string) => {
        ctx.clearRect(0, 0, 480, 96)
        ctx.fillText(text, 4, 68)
        return Buffer.from(ctx.getImageData(0, 0, w, 96).data)
      }
      expect(left(mixed).equals(left(first))).toBe(true)
    }
  },
)

test.skipIf(!existsSync(indic))('Devanagari conjuncts and reordered vowels use their shaped advances', () => {
  const ctx = context(indic)
  const samples = ['नमस्ते', 'क्ष', 'हिन्दी']
  const widths = samples.map((text) => ctx.measureText(text).width)
  // Measured with @napi-rs/canvas 1.2.1. Kohinoor and Noto form different
  // glyph clusters for the half consonants in नमस्ते and हिन्दी.
  const expected = mac ? [99.216, 35.952, 88.656] : [101.376, 34.176, 90.144]
  const counts = mac ? [3, 1, 2] : [4, 1, 3]
  expect(widths.map((w) => Number(w.toFixed(3)))).toEqual(expected)
  expect(widths[1]).toBeLessThan(ctx.measureText('क').width + ctx.measureText('ष').width)
  ctx.letterSpacing = '3px'
  for (const [i, clusters] of counts.entries())
    expect(ctx.measureText(samples[i]).width).toBeCloseTo(widths[i] + 3 * clusters, 3)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'center'
  ctx.translate(40, 0)
  ctx.strokeText(samples[0], 60, 70, 48)
  const alpha = ctx.getImageData(0, 0, 480, 96).data
  const columns = new Set<number>()
  for (let i = 3; i < alpha.length; i += 4) if (alpha[i]) columns.add((i >> 2) % 480)
  expect(Math.min(...columns)).toBeGreaterThanOrEqual(70)
  expect(Math.max(...columns)).toBeLessThanOrEqual(130)
  expect(columns.size).toBeGreaterThan(30)
})
