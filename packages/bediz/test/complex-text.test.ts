import { existsSync, readFileSync } from 'node:fs'
import { clearAllCache, createCanvas, GlobalFonts, setTextRenderer } from '@code-a-man/bediz'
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

test('a single registered face matches the general path for accents and full RGBA reads', () => {
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'SingleFace')).toBeTruthy()
  const ctx = createCanvas(512, 160).getContext('2d')
  const draw = (family: string, text: string) => {
    ctx.canvas.width = 512
    ctx.font = `bold 42px ${family}`
    ctx.lineJoin = 'round'
    ctx.lineWidth = 4
    ctx.strokeText(text, 8, 80)
    ctx.fillText(text, 8, 80)
    const pixels = ctx.getImageData(0, 0, 512, 160)
    const reference = ctx.getImageData(0, 0, 512, 160, { colorSpace: 'srgb' })
    expect(pixels.data.some((v) => v > 0)).toBe(true)
    expect(Buffer.from(pixels.data).equals(Buffer.from(reference.data))).toBe(true)
    return Buffer.from(pixels.data)
  }
  expect(draw('SingleFace', 'a\u0301a\u0301 b a\u0301')).toEqual(draw('SingleFace', 'áá b á'))
  expect(draw('SingleFace', 'e\u0301 e\u0301')).toEqual(draw('SingleFace', 'é é'))
  expect(draw('SingleFace', 'a\u0301e\u0301')).toEqual(draw('SingleFace', 'áé'))
  expect(draw('SingleFace', 'Жéa\u0301a\u0301πİ')).toEqual(draw('SingleFace', 'Жéááπİ'))
  expect(draw('SingleFace', 'ΩA\u0301Ж')).toEqual(draw('SingleFace', 'ΩÁЖ'))
  for (const text of ['A\u0301 e\u0301', 'Å\u0301 a\u0302\u0301', '1\u0301 _\u0301', 'İstanbul']) {
    const single = draw('"SingleFace"', text)
    expect(single.equals(draw('SingleFace, SingleFace', text))).toBe(true)
  }
})

test('reusing a short run keeps placement and paint state local to each command', () => {
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'Reuse')).toBeTruthy()
  const draw = (second: string) => {
    const ctx = createCanvas(512, 160).getContext('2d')
    ctx.font = 'bold 42px Reuse'
    ctx.lineJoin = 'round'
    ctx.strokeText('a\u0301a\u0301', 10, 48)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.letterSpacing = '3px'
    ctx.fillStyle = '#4060e2'
    ctx.fillText(second, 480, 92)
    ctx.setLineDash([4, 2])
    ctx.strokeText(second, 480, 92)
    return Buffer.from(ctx.getImageData(0, 0, 512, 160).data)
  }
  expect(draw('a\u0301a\u0301').equals(draw('áá'))).toBe(true)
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

test.skipIf(!mac || !existsSync(arabic))('CoreText reuse respects font size and cache clearing', () => {
  const ctx = context(arabic)
  const sample = (size: number) => {
    ctx.font = `${size}px LayoutTest`
    ctx.clearRect(0, 0, 480, 96)
    ctx.fillText('العربية', 8, 68)
    return {
      width: ctx.measureText('العربية').width,
      data: Buffer.from(ctx.getImageData(0, 0, 480, 96).data),
    }
  }
  const large = sample(48)
  expect(sample(24).width).toBeCloseTo(large.width / 2, 3)
  expect(sample(48).data.equals(large.data)).toBe(true)
  clearAllCache()
  expect(sample(48).data.equals(large.data)).toBe(true)
})

test.skipIf(!existsSync(arabic))('RTL spaces stay on the correct side of a shaped line', () => {
  const ctx = context(arabic)
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  const words = 'مرحبا بكم'
  const space = ctx.measureText(' ').width
  function render(text: string, right: number) {
    ctx.clearRect(0, 0, 480, 96)
    ctx.strokeText(text, right, 64)
    ctx.fillText(text, right, 64)
    return Buffer.from(ctx.getImageData(0, 0, 480, 96).data)
  }
  expect(ctx.measureText(` ${words} `).width).toBeCloseTo(ctx.measureText(words).width + 2 * space, 3)
  const plain = render(words, 370)
  expect(plain.some((byte) => byte > 0)).toBe(true)
  const right = ctx.measureText(words).actualBoundingBoxRight
  for (const suffix of [' ', '   ']) {
    const text = words + suffix
    expect(ctx.measureText(text).actualBoundingBoxRight).toBeCloseTo(right, 3)
    expect(render(text, 370).equals(plain)).toBe(true)
  }
  expect(render(` ${words}`, 370 + space).equals(plain)).toBe(true)
})

test.skipIf(!existsSync(arabic))('single-script words preserve fallback glyphs and advances', () => {
  const ctx = context(arabic)
  expect(GlobalFonts.registerFromPath('../../assets/SpaceGrotesk-Bold.ttf', 'LatinOnly')).toBeTruthy()
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'
  ctx.lineWidth = 6
  ctx.lineJoin = 'round'
  function render(text: string, family: string) {
    ctx.font = `48px ${family}`
    ctx.clearRect(0, 0, 480, 96)
    ctx.strokeText(text, 450, 64)
    ctx.fillText(text, 450, 64)
    return {
      width: ctx.measureText(text).width,
      pixels: Buffer.from(ctx.getImageData(0, 0, 480, 96).data),
    }
  }
  for (const word of ['العربية', 'مرحبا']) {
    const direct = render(word, 'LayoutTest')
    const fallback = render(word, 'LatinOnly, LayoutTest')
    expect(direct.width).toBeGreaterThan(0)
    expect(fallback.width).toBeCloseTo(direct.width, 3)
    expect(fallback.pixels.equals(direct.pixels)).toBe(true)
  }
})

const rtlFace = process.env.BEDIZ_FONT_AR ?? '/System/Library/Fonts/Supplemental/Arial.ttf'
test.skipIf(!mac || !existsSync(rtlFace))('plain RTL words match CoreText at a fixed right edge', () => {
  expect(GlobalFonts.registerFromPath(rtlFace, 'PlainRTL')).toBeTruthy()
  const ctx = createCanvas(480, 96).getContext('2d')
  ctx.font = '48px PlainRTL'
  ctx.textAlign = 'right'
  ctx.lineWidth = 5
  const draw = (text: string, direction: 'rtl' | 'ltr') => {
    ctx.direction = direction
    ctx.clearRect(0, 0, 480, 96)
    ctx.strokeText(text, 450, 64)
    ctx.fillText(text, 450, 64)
    return Buffer.from(ctx.getImageData(0, 0, 480, 96).data)
  }
  // With one strong script, paragraph direction cannot reorder the word.
  const words = ['مرحبا', 'العربية', 'سلام', 'لالا', 'بلاسلام', 'لألا', 'علَى', 'שלום', 'אבגד', 'שָׁלוֹם']
  for (const word of words) {
    const actual = draw(word, 'rtl')
    expect(actual.some((v) => v > 0)).toBe(true)
    expect(actual.equals(draw(word, 'ltr'))).toBe(true)
  }
})

const japanese = process.env.BEDIZ_FONT_JA ?? '/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf'
for (const [file, text, join] of [
  [japanese, '日本語かなカナ', 'miter'],
  [arabic, 'مرحبا', 'round'],
] as const) {
  test.skipIf(!existsSync(file))(`first and repeated ${join} strokes match full text replay`, () => {
    expect(GlobalFonts.registerFromPath(file, 'FirstFrame')).toBeTruthy()
    const ctx = createCanvas(512, 160).getContext('2d')
    ctx.font = '48px FirstFrame'
    ctx.lineJoin = join
    ctx.lineWidth = 8
    ctx.strokeStyle = '#ff4057'
    ctx.fillStyle = '#fff'
    ctx.direction = join === 'round' ? 'rtl' : 'ltr'
    const x = ctx.direction === 'rtl' ? 488 : 24
    ctx.strokeText(text, x, 96)
    ctx.fillText(text, x, 96)
    const first = Buffer.from(ctx.getImageData(0, 0, 512, 160).data)
    expect(first.some((v) => v > 0)).toBe(true)
    for (let i = 0; i < 2; i++) {
      expect(first.equals(Buffer.from(ctx.getImageData(0, 0, 512, 160).data))).toBe(true)
    }
    // A one-pixel transparent margin forces the general read path.
    const padded = ctx.getImageData(0, 0, 512, 161).data
    expect(first.equals(Buffer.from(padded.subarray(0, first.length)))).toBe(true)
  })
}
