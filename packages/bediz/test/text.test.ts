import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createCanvas, GlobalFonts, loadImage } from '@code-a-man/bediz'
import { expect, test } from 'vitest'
import { nativeTarget } from '../src/native/target.js'

const font = '../../assets/SpaceGrotesk-Bold.ttf'
GlobalFonts.registerFromPath(font, 'Metrics')

function context() {
  const ctx = createCanvas(180, 90).getContext('2d')
  ctx.font = '32px Metrics'
  return ctx
}

test('width, ink, typographic and baseline fields are independent read-only snapshots', () => {
  const c = context()
  const m = c.measureText('Ag')
  expect(m.width).toBeCloseTo(40.704, 3)
  expect(m.actualBoundingBoxLeft).toBe(0)
  expect(m.actualBoundingBoxRight).toBeCloseTo(39.288, 3)
  expect(m.actualBoundingBoxAscent).toBe(22)
  expect(m.actualBoundingBoxDescent).toBe(6)
  expect([m.fontBoundingBoxAscent, m.fontBoundingBoxDescent]).toEqual([31, 9])
  expect([m.emHeightAscent, m.emHeightDescent]).toEqual([24.671875, 7.328125])
  expect(m.hangingBaseline).toBeCloseTo(24.8, 4)
  expect(m.ideographicBaseline).toBe(-9)
  expect(Object.is(m.alphabeticBaseline, -0)).toBe(true)
  expect(Object.prototype.toString.call(m)).toBe('[object TextMetrics]')
  expect(Object.keys(m)).toEqual([])
  expect(Reflect.set(m, 'width', 10)).toBe(false)
  expect(c.measureText('Ag')).not.toBe(m)
  c.scale(2, 3)
  expect(c.measureText('Ag').width).toBe(m.width)
  c.font = '16px Metrics'
  expect(c.measureText('Ag').width).toBe(m.width / 2)
  expect(m.width).toBeCloseTo(40.704, 3)
})

test('alignment follows direction and context state, including resize', () => {
  const c = context()
  expect([c.textAlign, c.textBaseline, c.direction]).toEqual(['start', 'alphabetic', 'ltr'])
  c.save()
  c.direction = 'rtl'
  const right = c.measureText('Ag')
  expect(right.actualBoundingBoxLeft).toBe(right.width)
  c.textAlign = 'end'
  expect(c.measureText('Ag').actualBoundingBoxLeft).toBe(0)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const m = c.measureText('Ag')
  expect(m.actualBoundingBoxLeft).toBe(m.width / 2)
  expect([m.emHeightAscent, m.emHeightDescent]).toEqual([16, 16])
  expect(m.alphabeticBaseline).toBe(-8.671875)
  Object.assign(c, { textAlign: 'CENTER', textBaseline: 'invalid', direction: 'foo' })
  expect([c.textAlign, c.textBaseline, c.direction]).toEqual(['center', 'middle', 'rtl'])
  c.direction = 'inherit'
  expect(c.direction).toBe('ltr')
  c.restore()
  expect([c.textAlign, c.textBaseline]).toEqual(['start', 'alphabetic'])
  c.textAlign = 'left'
  c.canvas.width = 100
  expect(c.textAlign).toBe('start')
})

test('whitespace, kerning, empty text and argument conversion', () => {
  const c = context()
  expect(c.measureText('A\tV').width).toBe(c.measureText('A V').width)
  expect(c.measureText('A\nV').width).toBe(c.measureText('A V').width)
  expect(c.measureText('AV').width).toBeCloseTo(38.592, 3)
  expect(c.measureText('  A  ').actualBoundingBoxLeft).toBeCloseTo(-16.256, 3)
  expect(c.measureText(' ').actualBoundingBoxRight).toBe(0)
  expect(c.measureText('').width).toBe(0)
  expect(c.measureText('').fontBoundingBoxAscent).toBe(31)
  expect(() => Reflect.apply(c.measureText, c, [])).toThrow(/1 argument required/)
  expect(() => Reflect.apply(c.measureText, c, [Symbol()])).toThrow(TypeError)
  expect(() => Reflect.apply(c.fillText, c, ['A', 1])).toThrow(/3 arguments required/)
  expect(() => Reflect.apply(c.strokeText, c, ['A', 1n, 1])).toThrow(TypeError)
})

test('fill and stroke use the same six baseline and alignment offsets as measurement', () => {
  for (const op of ['fillText', 'strokeText'] as const) {
    for (const baseline of ['top', 'hanging', 'middle', 'alphabetic', 'ideographic', 'bottom'] as const) {
      const a = context(),
        b = context()
      a.textAlign = 'center'
      a.textBaseline = baseline
      const m = a.measureText('Ag')
      a[op]('Ag', 90, 45)
      b[op]('Ag', 90 - m.width / 2, 45 - m.alphabeticBaseline)
      expect(a.canvas.encodeSync('png').equals(b.canvas.encodeSync('png'))).toBe(true)
    }
  }
})

test('round text outlines survive deferred PNG encoding', async () => {
  const canvas = createCanvas(1080, 400)
  const ctx = canvas.getContext('2d')
  ctx.font = '60px Metrics'
  ctx.lineWidth = 10
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#0e0d10'
  ctx.fillStyle = '#ffffff'
  ctx.strokeText('KEPALA BERISIK?', 100, 200)
  ctx.fillText('KEPALA BERISIK?', 100, 200)

  const image = await loadImage(await canvas.encode('png'))
  const copy = createCanvas(1080, 400).getContext('2d')
  copy.drawImage(image, 0, 0)
  // Sample outside, on the outline and inside the first letter.
  const pixel = (x: number) => Array.from(copy.getImageData(x, 180, 1, 1).data)
  expect(pixel(95)).toEqual([0, 0, 0, 0])
  expect(pixel(101)).toEqual([14, 13, 16, 255])
  expect(pixel(107)).toEqual([255, 255, 255, 255])
})

test('maxWidth compresses horizontally around the anchor and leaves subsequent draws alone', async () => {
  const c = context()
  c.textAlign = 'right'
  c.fillText('Ag', 120, 42, 26)
  c.fillRect(140, 64, 2, 2)
  const pixels = c.getImageData(0, 0, 180, 90).data
  let x0 = 180,
    y0 = 90,
    x1 = 0,
    y1 = 0
  for (let i = 0; i < 180 * 60; i++)
    if (pixels[i * 4 + 3]) {
      const x = i % 180,
        y = Math.floor(i / 180)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  expect([x0, x1, y0, y1]).toEqual([94, 118, 19, 48])
  expect(pixels[(64 * 180 + 140) * 4 + 3]).toBe(255)
  const png = c.canvas.encodeSync('png')
  c.fillText('AV', 80, 70, 0)
  c.fillText('AV', 80, 70, Infinity)
  expect(await c.canvas.encode('png')).toEqual(png)
})

test('measurement cache never shares writable results or stale font and alignment state', () => {
  const c = context()
  const original = c.measureText('Ag')
  Object.defineProperty(original, 'width', { value: 900 })
  expect(c.measureText('Ag').width).toBeCloseTo(40.704, 3)
  c.textAlign = 'right'
  expect(c.measureText('Ag').actualBoundingBoxLeft).toBeCloseTo(40.704, 3)
  c.textBaseline = 'top'
  expect(c.measureText('Ag').emHeightAscent).toBe(0)
  for (let i = 0; i < 300; i++) c.measureText(`SIRA #${i}`)
  expect(c.measureText('Ag').width).toBeCloseTo(40.704, 3)
  expect(c.measureText('A\u200bV').width).toBeCloseTo(40.064, 3)
  expect(c.measureText('A\u200dV').width).toBeCloseTo(c.measureText('AV').width, 3)
})

test('replacing an alias invalidates the parsed CSS font and its measurements', () => {
  const data = readFileSync(font)
  expect(GlobalFonts.register(data, 'Replace')).toBeTruthy()
  const c = context()
  c.font = '32px Replace'
  const width = c.measureText('Ag').width
  // Double unitsPerEm in a second copy of the same TrueType face.
  const head = data.readUInt32BE(data.indexOf('head') + 8)
  data.writeUInt16BE(2 * data.readUInt16BE(head + 18), head + 18)
  expect(GlobalFonts.register(data, 'Replace')).toBeTruthy()
  expect(c.measureText('Ag').width).toBe(width / 2)
})

test('native rendering reuses private mask storage and keeps returned PNGs immutable', () => {
  const binding = createRequire(import.meta.url)(`../dist/bediz.${nativeTarget()}.node`)
  const resources = [readFileSync(font), Buffer.alloc(8192)]
  const storage = resources[1]
  const draw = (text: string) =>
    binding.render(
      Buffer.from(
        JSON.stringify({
          w: 120,
          h: 48,
          format: 'png',
          level: 1,
          filters: 8,
          commands: [
            { op: 'font', args: [0, 1], text: '' },
            { op: 'fillText', args: [3, 32, 24, 0, 0, 0, 0, 0, 0, 0xffffffff], text },
          ],
        }),
      ),
      resources,
    ) as Buffer
  const first = draw('AV')
  const copy = Buffer.from(first)
  expect(resources[1] === storage).toBe(true)
  expect(draw('İpek').equals(first)).toBe(false)
  expect(resources[1] === storage).toBe(true)
  expect(draw('AV').equals(copy)).toBe(true)
  expect(first.equals(copy)).toBe(true)
})

test('letter and word spacing change positions and widths, including the trailing advance', () => {
  const c = context()
  expect([c.letterSpacing, c.wordSpacing]).toEqual(['0px', '0px'])
  const original = c.measureText('A V')
  c.letterSpacing = '2px'
  c.wordSpacing = '5px'
  const m = c.measureText('A V')
  expect(m.width - original.width).toBeCloseTo(11, 5)
  expect(m.actualBoundingBoxRight - original.actualBoundingBoxRight).toBeCloseTo(9, 5)
  expect(c.measureText('AV').width).toBeCloseTo(42.592, 3)
  expect(c.measureText('A\tV').width).toBe(m.width)
  expect(c.measureText('A\u00a0V').width).toBe(m.width)
  expect(c.measureText(' A V').width).toBeCloseTo(64.32, 3)
  expect(c.measureText('  ').actualBoundingBoxRight).toBeCloseTo(10.128, 3)
  expect(c.measureText('A\u200bV').width).toBeCloseTo(44.064, 3)
  c.letterSpacing = '-20px'
  expect(c.measureText('AV').width).toBeCloseTo(-1.408, 3)
  c.letterSpacing = '0px'
  c.wordSpacing = '0px'
  expect(c.measureText('A V').width).toBe(original.width)
})

test('spacing setters follow CSS tokens, font changes and save/restore', () => {
  const c = context()
  c.letterSpacing = '+.5EM'
  c.wordSpacing = '1ch'
  expect(c.letterSpacing).toBe('0.5em')
  const width = c.measureText('A V').width
  expect(width).toBeCloseTo(116.928, 3)
  for (const value of [' 3px', '4px ', '2%', '0', 'calc(2px)', '1/**/px', 'normal']) c.letterSpacing = value
  expect(c.letterSpacing).toBe('0.5em')
  expect(() => Reflect.set(c, 'wordSpacing', Symbol())).toThrow(TypeError)
  c.save()
  expect([c.letterSpacing, c.wordSpacing]).toEqual(['', ''])
  expect(c.measureText('A V').width).toBe(width)
  c.letterSpacing = '0.50em'
  expect(c.letterSpacing).toBe('')
  c.font = '2em Metrics'
  expect(c.measureText('A V').width).toBeCloseTo(60.12, 3)
  c.restore()
  expect([c.letterSpacing, c.wordSpacing]).toEqual(['0.5em', '1ch'])
  expect(c.measureText('A V').width).toBe(width)
  c.fillRect(0, 0, 2, 2)
  c.save()
  c.reset()
  c.restore()
  expect(c.getImageData(0, 0, 1, 1).data[3]).toBe(0)
  expect([c.letterSpacing, c.wordSpacing, c.font]).toEqual(['0px', '0px', '10px sans-serif'])
})

test('both text operations freeze spacing and center the measured advance', async () => {
  for (const op of ['fillText', 'strokeText'] as const) {
    const a = context(),
      b = context()
    a.letterSpacing = '3px'
    a.wordSpacing = '4px'
    a.textAlign = 'center'
    const x = 90 - a.measureText('I I').width / 2
    a[op]('I I', 90, 60)
    a.letterSpacing = '-2px'
    a.wordSpacing = '0px'
    b[op]('I', x, 60)
    b[op]('I', x + b.measureText('I ').width + 10, 60)
    expect(a.canvas.encodeSync('png').equals(b.canvas.encodeSync('png'))).toBe(true)
    expect(await a.canvas.encode('png')).toEqual(b.canvas.encodeSync('png'))
  }
})

test('direction positions outer spaces of Latin runs and invalidates cached measurements', () => {
  const c = context()
  c.textAlign = 'left'
  c.letterSpacing = '2px'
  c.wordSpacing = '5px'
  const ltr = c.measureText('  A  ')
  c.direction = 'rtl'
  const rtl = c.measureText('  A  ')
  expect(rtl.width - ltr.width).toBeCloseTo(20, 4)
  expect(rtl.actualBoundingBoxLeft).toBeCloseTo(-30.256, 3)
  expect(c.measureText(' A V').width).toBeCloseTo(69.32, 3)
  expect(c.measureText(' A').actualBoundingBoxLeft).toBe(0)
  c.fillText('A ', 16, 40)
  const ref = context()
  ref.fillText('A', 16 + 15.128, 40)
  expect(c.canvas.encodeSync('png').equals(ref.canvas.encodeSync('png'))).toBe(true)
})

test('raw reads save glyph masks before returning the pixel buffer', () => {
  const binding = createRequire(import.meta.url)(`../dist/bediz.${nativeTarget()}.node`)
  const assets = [readFileSync(font), Buffer.alloc(1)]
  const request = Buffer.from(
    JSON.stringify({
      w: 120,
      h: 48,
      format: 'raw',
      level: 1,
      filters: 8,
      commands: [
        { op: 'font', args: [0, 1], text: '' },
        { op: 'fillText', args: [3, 32, 24, 0, 0, 0, 0, 0, 0, 0xffffffff], text: 'AV' },
        { op: 'read', args: [0, 0, 120, 48], text: '' },
      ],
    }),
  )
  const first = binding.render(request, assets) as Buffer
  expect(assets[1].length).toBeGreaterThan(1)
  expect(first.equals(binding.render(request, assets))).toBe(true)
})

test('stroked glyph masks preserve edge blending, layout and intervening paints', async () => {
  function draw(background: string, x = 8, lineWidth = 5) {
    const c = context()
    c.fillStyle = background
    c.fillRect(0, 0, 180, 90)
    c.lineWidth = lineWidth
    c.lineJoin = 'round'
    c.strokeStyle = '#af3042'
    c.strokeText('Q8 SV', x, 49)
    c.fillStyle = 'white'
    c.fillText('Q8 SV', x, 49)
    return c
  }
  const read = (c: ReturnType<typeof draw>) => Buffer.from(c.getImageData(0, 0, 180, 90).data)
  const first = read(draw('#1d89a3'))
  const dark = draw('#090b0d')
  const pending = dark.canvas.encode('png')
  const expected = dark.canvas.encodeSync('png')
  expect((await pending).equals(expected)).toBe(true)
  expect(first.equals(read(draw('#1d89a3')))).toBe(true)
  expect(first.equals(read(draw('#1d89a3', 12)))).toBe(false)
  expect(first.equals(read(draw('#1d89a3', 8, 9)))).toBe(false)
  expect(first.equals(read(draw('#1d89a3')))).toBe(true)
})

test.each(['round', 'miter'] as const)('full RGBA reads preserve changing %s labels', (join) => {
  function draw(width: number, label: string, lineWidth: number, x: number) {
    const c = createCanvas(width, 240).getContext('2d')
    c.font = 'bold 60px Metrics'
    c.lineJoin = join
    c.lineWidth = lineWidth
    c.strokeStyle = '#ff4057'
    c.strokeText(label, x, 165)
    c.fillStyle = '#fff'
    c.fillText(label, x, 165)
    return Buffer.from(c.getImageData(0, 0, 800, 240).data.buffer)
  }
  for (const [i, text] of ['0', '1', '29', '307', 'İ', 'Şg', '21', '0'].entries()) {
    const width = i === 6 ? 4 : 10
    const x = i === 5 ? 7.25 : 48
    const label = `Bediz Canvas ${text}`
    // The wider surface uses a partial read and a separate mask key.
    const expected = draw(801, label, width, x)
    const actual = draw(800, label, width, x)
    expect(actual.equals(expected)).toBe(true)
    actual.fill(255)
  }
})

test('browser text shares horizontal quarter-pixel phases without rounding advances', () => {
  for (const op of ['fillText', 'strokeText'] as const) {
    const draw = (x: number) => {
      const c = createCanvas(360, 200).getContext('2d')
      c.font = 'bold 60px Metrics'
      c.lineJoin = 'round'
      c.lineWidth = 8
      c[op]('O', x, 96)
      return Buffer.from(c.getImageData(0, 0, 360, 200).data)
    }
    const a = draw(12)
    expect(a.some((v) => v !== 0)).toBe(true)
    expect(draw(12.1).equals(a)).toBe(true)
    expect(draw(12.18).equals(a)).toBe(false)
    expect(draw(12.18).equals(draw(12.25))).toBe(true)
    expect(draw(-4.1).equals(draw(-4))).toBe(true)
  }
})

test('repeated glyphs blend in order across full reads and PNG snapshots', async () => {
  function draw(split: boolean) {
    const c = createCanvas(400, 180).getContext('2d')
    c.font = 'bold 60px Metrics'
    c.fontKerning = 'none'
    c.lineJoin = 'round'
    c.lineWidth = 12
    c.fillStyle = '#095436'
    c.fillRect(0, 0, 400, 180)
    c.strokeStyle = '#fc5475a0'
    c.fillStyle = 'white'
    const step = c.measureText('O').width
    for (const op of ['strokeText', 'fillText'] as const) {
      if (split) {
        for (let i = 0; i < 6; i++) c[op]('O', 40 + i * step, 116)
      } else c[op]('OOOOOO', 40, 116)
    }
    return c
  }
  const whole = draw(false)
  const raw = Buffer.from(whole.getImageData(0, 0, 400, 180).data)
  const png = await whole.canvas.encode('png')
  expect(png.equals(draw(true).canvas.encodeSync('png'))).toBe(true)
  const copy = createCanvas(400, 180).getContext('2d')
  copy.drawImage(await loadImage(png), 0, 0)
  expect(Buffer.from(copy.getImageData(0, 0, 400, 180).data).equals(raw)).toBe(true)
})
