import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvas, FontKey, GlobalFonts, getTextRenderer, setTextRenderer } from '@code-a-man/bediz'
import { afterEach, expect, test } from 'vitest'

const face = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
function narrow() {
  const bytes = Buffer.from(face)
  const head = bytes.readUInt32BE(bytes.indexOf('head') + 8)
  bytes.writeUInt16BE(2 * bytes.readUInt16BE(head + 18), head + 18)
  return bytes
}

afterEach(() => {
  GlobalFonts.removeAll()
  setTextRenderer('portable')
})

test('registration, aliasing and batch removal invalidate live lookups without changing recorded text', async () => {
  const canvas = createCanvas(120, 52)
  const c = canvas.getContext('2d')
  const a = GlobalFonts.register(face, 'Fallback')
  expect(a).toBeInstanceOf(FontKey)
  c.font = '32px Late, Fallback'
  const wide = c.measureText('Ag').width
  const data = narrow()
  const b = GlobalFonts.register(data, 'Narrow')
  if (!a || !b) throw Error('font rejected')
  data.fill(0)
  expect(b.typefaceId).not.toBe(a.typefaceId)
  expect(GlobalFonts.setAlias('Narrow', 'Late')).toBe(true)
  expect(c.measureText('Ag').width).toBe(wide / 2)
  c.fillText('Ag', 4, 40)
  const before = canvas.encode('png')
  expect(GlobalFonts.removeBatch([b, b])).toBe(1)
  expect(c.measureText('Ag').width).toBe(wide)
  expect(GlobalFonts.remove(b)).toBe(false)
  expect(GlobalFonts.has('Late')).toBe(false)
  expect(GlobalFonts.removeAll()).toBe(1)
  expect(await before).toEqual(canvas.encodeSync('png'))
})

test('width, angle and weight descriptors select actual outlines and restore with the context', () => {
  const c = createCanvas(100, 52).getContext('2d')
  expect(GlobalFonts.register(face, 'Multi', { weight: '400 500' })).toBeTruthy()
  expect(
    GlobalFonts.register(narrow(), 'Multi', { weight: 'bold', stretch: 'expanded', style: 'italic' }),
  ).toBeTruthy()
  c.font = 'bold 32px Multi'
  const wide = c.measureText('Ag').width
  c.save()
  c.fontStretch = 'expanded'
  const small = c.measureText('Ag').width
  expect(small).toBe(wide / 2)
  c.fillText('Ag', 0, 40)
  const ink = c.getImageData(0, 0, 100, 52).data
  expect(ink.some(Boolean)).toBe(true)
  expect(ink.some((v, i) => v && (i >> 2) % 100 > small + 2)).toBe(false)
  c.restore()
  expect(c.fontStretch).toBe('normal')
  expect(c.measureText('Ag').width).toBe(wide)
  c.font = 'italic bold expanded 32px Multi'
  expect(c.fontStretch).toBe('expanded')
  expect(c.font).toBe('italic bold 32px Multi')
  expect(c.measureText('Ag').width).toBe(small)
})

test('font lists and metadata are snapshots, invalid descriptors register nothing', () => {
  expect(GlobalFonts.register(face, 'Bad', { weight: 'lighter' })).toBeNull()
  expect(GlobalFonts.register(face, 'Bad', { style: 'oblique 95deg' })).toBeNull()
  expect(GlobalFonts.register(face, 'Bad', { stretch: '-10%' })).toBeNull()
  expect(GlobalFonts.has('Bad')).toBe(false)
  const a = GlobalFonts.register(face, 'Grotesk')
  expect(GlobalFonts.register(face, 'Other')?.typefaceId).toEqual(a?.typefaceId)
  const list = GlobalFonts.families
  expect(list.find((f) => f.family === 'Grotesk')?.styles).toEqual([
    { weight: 700, width: 'normal', style: 'normal' },
  ])
  list.length = 0
  expect(GlobalFonts.has('Space Grotesk')).toBe(true)
  expect(GlobalFonts.getVariationAxes('Grotesk', 700, 5, 0)).toEqual([])
  expect(GlobalFonts.hasVariations('Grotesk', 700, 5, 0)).toBe(false)
  expect(GlobalFonts.removeAll()).toBe(1)
  expect(GlobalFonts.families).toEqual([])
})

test('a directory registration retains its original bytes until removal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bediz-'))
  try {
    const path = join(dir, 'test.TTF')
    writeFileSync(path, face)
    expect(GlobalFonts.loadFontsFromDir(dir)).toBe(1)
    writeFileSync(path, narrow())
    const a = GlobalFonts.registerFromPath(path, 'Saved')
    if (!a) throw Error('font rejected')
    const c = createCanvas(10, 10).getContext('2d')
    c.font = '32px Saved'
    const width = c.measureText('Ag').width
    expect(GlobalFonts.remove(a)).toBe(true)
    GlobalFonts.registerFromPath(path, 'Saved')
    expect(c.measureText('Ag').width).toBe(width / 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('text mode selection preserves registered faces and rejects unknown modes', () => {
  GlobalFonts.register(face, 'Portable')
  const c = createCanvas(100, 50).getContext('2d')
  c.font = '30px Portable'
  expect(getTextRenderer()).toBe('portable')
  const width = c.measureText('AV').width
  expect(c.measureText('x').actualBoundingBoxAscent).toBe(15)
  setTextRenderer('system')
  expect(c.measureText('AV').width).toBe(width)
  expect(c.measureText('x').actualBoundingBoxAscent).toBeCloseTo(process.platform === 'darwin' ? 14.88 : 15)
  expect(() => Reflect.apply(setTextRenderer, undefined, ['invalid'])).toThrow(TypeError)
  expect(getTextRenderer()).toBe('system')
  setTextRenderer('portable')
  expect(c.measureText('x').actualBoundingBoxAscent).toBe(15)
})

test('variation settings follow the drawing state and survive font selection', () => {
  const c = createCanvas(10, 10).getContext('2d')
  c.fontVariationSettings = "'wght' 100, 'wdth' 95, 'wght' calc(500 + 75)"
  c.font = '16px Example'
  expect(c.fontVariationSettings).toBe('"wdth" 95, "wght" 575')
  c.save()
  c.fontVariationSettings = '"opsz" 32'
  c.fontVariationSettings = '"wght" 1em'
  expect(c.fontVariationSettings).toBe('"opsz" 32')
  c.restore()
  expect(c.fontVariationSettings).toBe('"wdth" 95, "wght" 575')
  c.reset()
  expect(c.fontVariationSettings).toBe('normal')
})

test('a web registration shares the bytes but survives removal of the installed face', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bediz-'))
  try {
    const file = join(dir, 'grotesk.ttf')
    writeFileSync(file, face)
    expect(GlobalFonts.loadFontsFromDir(dir)).toBe(1)
    const installed = GlobalFonts.registerFromPath(file, 'DirectoryAlias')
    const web = GlobalFonts.register(face, 'BufferAlias')
    if (!installed || !web) throw Error('font rejected')
    expect(web.typefaceId).not.toBe(installed.typefaceId)
    expect(GlobalFonts.remove(installed)).toBe(true)
    expect(GlobalFonts.has('DirectoryAlias')).toBe(false)
    expect(GlobalFonts.has('BufferAlias')).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('font size adjustment scales a run, survives a font change and restores with the context', () => {
  GlobalFonts.register(face, 'TestFace')
  const c = createCanvas(180, 64).getContext('2d')
  c.font = '40px TestFace'
  const width = c.measureText('A').width
  c.save()
  c.fontSizeAdjust = '0.25'
  c.font = '40px TestFace'
  expect(c.measureText('A').width).toBeCloseTo(width / 2, 0)
  c.fontSizeAdjust = '-1'
  expect(c.fontSizeAdjust).toBe('0.25')
  c.fontSizeAdjust = '0'
  expect(c.measureText('A').width).toBe(0)
  c.fillText('A', 1, 40)
  expect(c.getImageData(0, 0, 180, 64).data.some(Boolean)).toBe(false)
  c.restore()
  expect(c.fontSizeAdjust).toBe('none')
  expect(c.measureText('A').width).toBe(width)
})

test.skipIf(process.platform !== 'darwin' || !!process.env.DISABLE_SYSTEM_FONTS_LOAD)(
  'system font widths include Apple ligatures and the Latin kerning feature',
  () => {
    setTextRenderer('system')
    const ctx = createCanvas(80, 40).getContext('2d')
    ctx.font = '20px "Apple Chancery"'
    expect(ctx.measureText('ti').width).toBeCloseTo((1142 * 20) / 2048, 6)
    expect(ctx.measureText('').width).toBe(0)
    ctx.font = '20px "STIX Two Math"'
    expect(ctx.measureText('ge').width).toBeCloseTo(19.06, 6)
  },
)

test.skipIf(process.platform !== 'darwin')('system italic changes ink without changing advances', () => {
  setTextRenderer('system')
  expect(GlobalFonts.register(face, 'SystemInk')).toBeTruthy()
  const ctx = createCanvas(96, 64).getContext('2d')
  ctx.font = '32px SystemInk'
  const plain = ctx.measureText('H')
  ctx.font = 'italic 32px SystemInk'
  const italic = ctx.measureText('H')
  expect(italic.width).toBe(plain.width)
  expect(italic.actualBoundingBoxRight - plain.actualBoundingBoxRight).toBeCloseTo(
    plain.actualBoundingBoxAscent / 4,
  )
  ctx.fillText('H', 8, 40)
  const pixels = ctx.getImageData(0, 0, 96, 64).data
  expect(pixels.some((v, i) => i % 4 === 3 && v > 0 && v < 255)).toBe(true)
  ctx.font = '32px SystemInk'
  expect(ctx.measureText('H').actualBoundingBoxRight).toBe(plain.actualBoundingBoxRight)
})
