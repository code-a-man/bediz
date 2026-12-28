import { convertSVGTextToPath, createCanvas, GlobalFonts, setTextRenderer } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

const japanese = [
  'Hiragino Sans',
  'Yu Gothic',
  'Noto Sans CJK JP',
  'Noto Sans JP',
  'IPAGothic',
  'WenQuanYi Zen Hei',
].some((name) => GlobalFonts.has(name))
const fallbackTest = test.skipIf(!japanese || !!process.env.DISABLE_SYSTEM_FONTS_LOAD)

afterEach(() => setTextRenderer('portable'))

for (const font of ['', '48px sans-serif', '48px Arial']) {
  fallbackTest(`Japanese glyphs use installed fonts with ${font || 'the default canvas font'}`, () => {
    for (const mode of ['portable', 'system'] as const) {
      setTextRenderer(mode)
      const ctx = createCanvas(80, 80).getContext('2d')
      if (font) ctx.font = font
      const ink = (text: string) => {
        ctx.clearRect(0, 0, 80, 80)
        ctx.fillText(text, 8, 58)
        return Buffer.from(ctx.getImageData(0, 0, 80, 80).data)
      }
      const missing = ink('\u{10ffff}')
      const glyphs = new Set<string>()
      for (const char of '日本あアー。') {
        const pixels = ink(char)
        expect(pixels.some(Boolean), char).toBe(true)
        expect(pixels.equals(missing), char).toBe(false)
        glyphs.add(pixels.toString('base64'))
      }
      expect(glyphs.size).toBe(6)
    }
  })
}

fallbackTest('mixed Japanese text retains the primary Latin advances and distinct outlines', () => {
  const ctx = createCanvas(240, 80).getContext('2d')
  ctx.font = '48px Arial'
  ctx.lang = 'ja'
  const width = (text: string) => ctx.measureText(text).width
  expect(width('A日本B')).toBeCloseTo(width('A') + width('日本') + width('B'), 2)
  const stroke = (text: string) => {
    ctx.clearRect(0, 0, 240, 80)
    ctx.strokeText(text, 8, 58)
    return Buffer.from(ctx.getImageData(0, 0, 240, 80).data)
  }
  expect(stroke('A日本B').equals(stroke('A本日B'))).toBe(false)
})

fallbackTest('SVG text resolves distinct Japanese outlines without a named Japanese font', () => {
  const paths = (text: string) =>
    convertSVGTextToPath(
      '<svg width="200" height="80" xmlns="http://www.w3.org/2000/svg">' +
        '<text x="5" y="55" font-family="Arial" font-size="48">' +
        text +
        '</text></svg>',
    ).toString()
  expect(paths('日')).toContain('<path ')
  expect(paths('日')).not.toEqual(paths('本'))
})

fallbackTest('removing and restoring system fonts updates the same canvas', () => {
  const ctx = createCanvas(80, 80).getContext('2d')
  ctx.font = '48px Arial'
  const ink = (text: string) => {
    ctx.clearRect(0, 0, 80, 80)
    ctx.fillText(text, 8, 58)
    return Buffer.from(ctx.getImageData(0, 0, 80, 80).data)
  }
  const glyph = ink('日')
  try {
    GlobalFonts.removeAll()
    expect(ink('日').equals(ink('本'))).toBe(true)
  } finally {
    GlobalFonts.loadSystemFonts()
  }
  expect(ink('日').equals(glyph)).toBe(true)
})

const zhFont = process.platform === 'darwin' ? 'Hiragino Sans GB' : 'WenQuanYi Zen Hei'
const jaFont = process.platform === 'darwin' ? 'Hiragino Sans' : 'IPAGothic'
test.skipIf(!GlobalFonts.has(zhFont) || !GlobalFonts.has(jaFont))(
  'language guides Han fallback only after the explicit families run out',
  () => {
    const ctx = createCanvas(180, 80).getContext('2d')
    const ink = (lang: string, family: string) => {
      ctx.lang = lang
      ctx.font = `48px ${family}`
      ctx.clearRect(0, 0, 180, 80)
      ctx.fillText('骨直令', 8, 58)
      return Buffer.from(ctx.getImageData(0, 0, 180, 80).data)
    }
    const ja = ink('ja', 'Arial')
    const zh = ink('zh-CN', 'Arial')
    expect(ja.equals(zh)).toBe(false)
    expect(ink('zh-CN', `Arial, ${jaFont}`).equals(ink('zh-CN', jaFont))).toBe(true)
    expect(ink('ja', `Arial, ${zhFont}`).equals(ink('ja', zhFont))).toBe(true)
  },
)

const korean = [
  'Apple SD Gothic Neo',
  'Malgun Gothic',
  'Noto Sans CJK KR',
  'Noto Sans KR',
  'WenQuanYi Zen Hei',
].some((name) => GlobalFonts.has(name))
test.skipIf(!korean)('Hangul selects a fallback without a language hint', () => {
  const ctx = createCanvas(120, 80).getContext('2d')
  ctx.font = '48px Arial'
  const ink = (text: string) => {
    ctx.clearRect(0, 0, 120, 80)
    ctx.fillText(text, 8, 58)
    return Buffer.from(ctx.getImageData(0, 0, 120, 80).data)
  }
  expect(ink('한글').equals(ink('글한'))).toBe(false)
})
