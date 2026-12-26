import { readFileSync } from 'node:fs'
import { createCanvas, GlobalFonts } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

const face = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
const defaults = {
  fontKerning: 'auto',
  fontOpticalSizing: 'auto',
  fontVariantCaps: 'normal',
  fontVariantPosition: 'normal',
  fontVariantNumeric: 'normal',
  fontVariantLigatures: 'normal',
  fontFeatureSettings: 'normal',
  textRendering: 'auto',
}

function context() {
  GlobalFonts.register(face, 'Features')
  const ctx = createCanvas(256, 216).getContext('2d')
  ctx.font = '64px Features'
  return ctx
}

afterEach(() => {
  GlobalFonts.removeAll()
})

test('text controls belong to each saved frame and reset with the canvas', () => {
  const c = context()
  expect(c).toMatchObject(defaults)
  const changed = {
    fontKerning: 'none',
    fontOpticalSizing: 'none',
    fontVariantCaps: 'small-caps',
    fontVariantPosition: 'sub',
    fontVariantNumeric: 'tabular-nums',
    fontVariantLigatures: 'none',
    fontFeatureSettings: '"ss01"',
    textRendering: 'geometricPrecision',
  }
  Object.assign(c, changed)
  c.save()
  Object.assign(c, defaults)
  expect(c).toMatchObject(defaults)
  c.restore()
  expect(c).toMatchObject(changed)
  expect(c.font).toBe('small-caps 64px Features')
  c.font = 'italic 700 28px Features'
  expect(c).toMatchObject({ ...changed, fontVariantCaps: 'normal' })
  c.fontVariantCaps = 'small-caps'
  expect(c.font).toBe('italic bold small-caps 28px Features')
  c.font = 'small-caps 20px Features'
  expect(c.fontVariantCaps).toBe('small-caps')
  c.reset()
  expect(c).toMatchObject(defaults)
  Object.assign(c, changed)
  c.canvas.width = 200
  expect(c).toMatchObject(defaults)
})

test('CSS values canonicalize while invalid values preserve the current settings', () => {
  const c = context()
  Object.assign(c, {
    fontOpticalSizing: ' NONE ',
    fontVariantPosition: ' SUPER ',
    fontKerning: 'NORMAL',
    fontVariantCaps: ' Small-Caps ',
    textRendering: 'optimizespeed',
  })
  expect(c).toMatchObject({ ...defaults, fontOpticalSizing: 'none', fontVariantPosition: 'super' })
  c.fontVariantNumeric = 'slashed-zero ordinal /* comment */ TABULAR-NUMS oldstyle-nums'
  c.fontVariantNumeric = 'proportional-nums tabular-nums'
  expect(c.fontVariantNumeric).toBe('oldstyle-nums tabular-nums ordinal slashed-zero')
  c.fontVariantLigatures = 'CONTEXTUAL no-common-ligatures'
  c.fontVariantLigatures = 'common-ligatures no-common-ligatures'
  expect(c.fontVariantLigatures).toBe('no-common-ligatures contextual')
  c.fontVariantLigatures =
    'no-contextual no-discretionary-ligatures no-common-ligatures no-historical-ligatures'
  expect(c.fontVariantLigatures).toBe('none')
  c.fontFeatureSettings = `'tnum' on, "kern" off, "ss01" 2, 'tnum' 3, 'tnum'`
  for (const invalid of ['"bad" 0', '"kern" 1.5', 'ss01', '"kern" 1,', '"kern" none'])
    c.fontFeatureSettings = invalid
  expect(c.fontFeatureSettings).toBe('"kern" 0, "ss01" 2, "tnum"')
  for (const name of Object.keys(defaults)) {
    expect(() => Reflect.set(c, name, Symbol())).toThrow(TypeError)
  }
})

test('kerning and OpenType overrides affect measurements and pending draw commands independently', () => {
  const c = context()
  const width = () => c.measureText('AVATAR').width
  expect(width()).toBeCloseTo(225.28, 2)
  c.fillText('AVATAR', 0, 56)
  c.save()
  c.fontKerning = 'none'
  expect(width()).toBeCloseTo(239.36, 2)
  c.fillText('AVATAR', 0, 128)
  c.fontFeatureSettings = '"kern" on'
  expect(width()).toBeCloseTo(225.28, 2)
  c.restore()
  c.fillText('AVATAR', 0, 200)
  const row = (n: number) => Buffer.from(c.getImageData(0, n * 72, 256, 72).data)
  expect(row(0).equals(row(1))).toBe(false)
  expect(row(0).equals(row(2))).toBe(true)
})

test('OpenType numeric, position and ligature settings select glyphs in the registered face', () => {
  const c = context()
  const width = () => c.measureText('123').width
  expect(width()).toBeCloseTo(105.856, 3)
  c.fontVariantNumeric = 'tabular-nums'
  expect(width()).toBeCloseTo(119.04, 2)
  c.fontFeatureSettings = '"tnum" 0'
  expect(width()).toBeCloseTo(105.856, 3)
  c.fontVariantNumeric = 'normal'
  c.fontFeatureSettings = 'normal'
  c.fontVariantPosition = 'super'
  expect(width()).toBeCloseTo(63.296, 3)
  c.fontVariantPosition = 'sub'
  expect(width()).toBeCloseTo(63.296, 3)
  c.fontVariantPosition = 'normal'
  c.fontKerning = 'none'
  c.fontVariantLigatures = 'common-ligatures'
  expect(c.measureText('ffi').width).toBeCloseTo(64, 2)
  c.fontFeatureSettings = '"liga" off'
  expect(c.measureText('ffi').width).toBeCloseTo(72.832, 3)
})

test('synthetic small caps shrink lowercase runs and retain the primary line metrics', () => {
  const c = context()
  const line = c.measureText('ABCDE')
  c.fontVariantCaps = 'small-caps'
  expect(c.measureText('ABCDE').width).toBe(line.width)
  expect(c.measureText('abcde').fontBoundingBoxAscent).toBe(line.fontBoundingBoxAscent)
  expect(c.measureText('AbCd').width).toBeCloseTo(141.64, 2)
  c.fontVariantCaps = 'all-small-caps'
  expect(c.measureText('ABCD').width).toBeCloseTo(117.36, 2)
})

test('default ligatures use language and yield to letter spacing unless explicitly enabled', () => {
  const c = context()
  c.lang = 'en'
  // The default path measures a compact font snapshot without explicit settings.
  expect(c.measureText('tttt').width).toBeCloseTo(100.096, 3)
  c.fontKerning = 'none'
  const width = () => c.measureText('ffi').width
  expect(width()).toBeCloseTo(64, 2)
  c.fillText('ffi', 1, 56)
  c.save()
  c.lang = 'tr-TR'
  expect(width()).toBeCloseTo(65.792, 3)
  c.restore()
  c.fontVariantLigatures = 'none'
  expect(width()).toBeCloseTo(72.832, 3)
  c.fillText('ffi', 1, 128)
  c.fontFeatureSettings = '"liga" on'
  c.fillText('ffi', 1, 200)
  const row = (n: number) => Buffer.from(c.getImageData(0, n * 72, 256, 72).data)
  expect(row(0).equals(row(1))).toBe(false)
  expect(row(0).equals(row(2))).toBe(true)
  c.fontVariantLigatures = 'common-ligatures'
  c.letterSpacing = '1px'
  expect(width()).toBeCloseTo(65, 2)
  c.fontFeatureSettings = 'normal'
  expect(width()).toBeCloseTo(75.832, 3)
  c.letterSpacing = '0px'
  c.fontVariantLigatures = 'normal'
  c.textRendering = 'optimizeSpeed'
  expect(width()).toBeCloseTo(72.832, 3)
})

test('contextual substitutions distinguish ordinals and fraction denominators', () => {
  const c = context()
  c.lang = 'en'
  c.fontKerning = 'none'
  c.fontVariantNumeric = 'ordinal'
  expect(c.measureText('A').width).toBeCloseTo(40.576, 3)
  expect(c.measureText('1A').width).toBeCloseTo(55.744, 3)
  expect(c.measureText('No.').width).toBeCloseTo(81.408, 3)
  c.fontVariantNumeric = 'diagonal-fractions'
  expect(c.measureText('15/20').width).toBeCloseTo(128.256, 3)
  c.fillText('1/1', 0, 56)
  // The numerator is above the denominator even when both use the same digit.
  expect(c.getImageData(0, 0, 20, 27).data.some(Boolean)).toBe(true)
  expect(c.getImageData(53, 46, 25, 12).data.some(Boolean)).toBe(true)
})
