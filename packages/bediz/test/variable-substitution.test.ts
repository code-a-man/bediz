import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@code-a-man/bediz'
import { deregisterAllFonts, registerFont } from '@code-a-man/bediz/node-canvas'
import { expect, test } from 'vitest'

// Keep the registered Space Grotesk outlines fixed. The only wght change in
// this fixture replaces the tabular-numerals lookup with superscripts at 650.
function variableFace() {
  const font = readFileSync('../../assets/SpaceGrotesk-Bold.ttf')
  const directory = (tag: string) => {
    for (let i = 12; i < 12 + font.readUInt16BE(4) * 16; i += 16)
      if (font.toString('ascii', i, i + 4) === tag) return i
    throw new Error(`Missing ${tag}`)
  }
  const old = directory('GSUB')
  const start = font.readUInt32BE(old + 8)
  const base = font.subarray(start, start + font.readUInt32BE(old + 12))
  const n = font.readUInt16BE(font.readUInt32BE(directory('maxp') + 8) + 4)
  const words = (...values: number[]) => {
    const out = Buffer.alloc(2 * values.length)
    for (const [i, v] of values.entries()) out.writeUInt16BE(v, i * 2)
    return out
  }
  const fvar = words(1, 0, 16, 2, 1, 20, 0, 8, 0x7767, 0x6874, 100, 0, 400, 0, 900, 0, 0, 256)
  const gvar = Buffer.concat([words(1, 0, 1, 0, 0, 20, n, 0, 0, 22 + 2 * n), Buffer.alloc(2 * (n + 1))])
  const list = base.readUInt16BE(6)
  const feature = (tag: string) => (base.indexOf(tag, list) - list - 2) / 6
  const sups = list + base.readUInt16BE(list + 6 + 6 * feature('sups'))
  const variations = Buffer.concat([
    words(1, 0, 0, 1, 0, 16, 0, 30), // FeatureVariations with one record
    words(1, 0, 6, 1, 0, 8192, 16384), // normalized axis in [0.5, 1]
    words(1, 0, 1, feature('tnum'), 0, 12), // FeatureTableSubstitution
    words(0, 1, base.readUInt16BE(sups + 4)),
  ])
  const gsub = Buffer.concat([base.subarray(0, 10), Buffer.alloc(4), base.subarray(10), variations])
  gsub.writeUInt16BE(1, 2)
  for (const offset of [4, 6, 8]) gsub.writeUInt16BE(base.readUInt16BE(offset) + 4, offset)
  gsub.writeUInt32BE(base.length + 4, 10)
  // Repurpose two unused directory slots, leaving offsets to all outlines intact.
  let at = font.length
  for (const [oldTag, tag, data] of [
    ['STAT', 'fvar', fvar],
    ['post', 'gvar', gvar],
    ['GSUB', 'GSUB', gsub],
  ] as const) {
    const entry = directory(oldTag)
    font.write(tag, entry)
    font.writeUInt32BE(at, entry + 8)
    font.writeUInt32BE(data.length, entry + 12)
    at += data.length
  }
  return Buffer.concat([font, fvar, gvar, gsub])
}

test('node-canvas font descriptors limit automatic weights and preserve explicit axis overrides', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bediz-font-'))
  try {
    const path = join(dir, 'variable.ttf')
    writeFileSync(path, variableFace())
    registerFont(path, { family: 'Pinned', weight: 'normal' })
    registerFont(path, { family: 'Heavy', weight: 'calc(700)', style: 'unknown' })
    registerFont(path, { family: 'Range', weight: '100 900' })
    const ctx = createCanvas(180, 96).getContext('2d')
    ctx.fontVariantNumeric = 'tabular-nums'
    const width = (font: string) => {
      ctx.font = font
      return ctx.measureText('123').width
    }
    const light = width('400 64px Range')
    const heavy = width('700 64px Range')
    expect(light).not.toBe(heavy)
    expect(width('700 64px Pinned')).toBe(light)
    expect(width('400 64px Heavy')).toBe(heavy)
    ctx.fontVariationSettings = '"wght" 400'
    expect(width('700 64px Heavy')).toBe(light)
  } finally {
    deregisterAllFonts()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('variable substitutions preserve advances and outlines across axes, text and feature changes', () => {
  const key = GlobalFonts.register(variableFace(), 'VariableFeatures')
  if (!key) throw new Error('Could not register variable test face')
  try {
    const ctx = createCanvas(180, 216).getContext('2d')
    ctx.font = '64px VariableFeatures'
    ctx.fontVariantNumeric = 'tabular-nums'
    const width = () => ctx.measureText('123').width
    expect(width()).toBeCloseTo(119.04, 2)
    ctx.fontVariationSettings = '"wght" 649'
    expect(width()).toBeCloseTo(119.04, 2)
    ctx.fillText('123', 0, 56)
    ctx.save()
    ctx.fontVariationSettings = '"wght" 650'
    expect(width()).toBeCloseTo(63.296, 3)
    ctx.fillText('123', 0, 128)
    ctx.fontFeatureSettings = '"tnum" 0'
    expect(width()).toBeCloseTo(105.856, 3)
    ctx.restore()
    ctx.fillText('123', 0, 200)
    const row = (n: number) => Buffer.from(ctx.getImageData(0, 72 * n, 180, 72).data)
    expect(row(1).some(Boolean)).toBe(true)
    expect(row(1).equals(row(0))).toBe(false)
    expect(row(2).equals(row(0))).toBe(true)
    ctx.fontVariantNumeric = 'normal'
    ctx.lang = 'en'
    expect(ctx.measureText('if').width).toBeCloseTo(44.928, 3)
    expect(ctx.measureText('ffi').width).toBeCloseTo(64, 2)
    ctx.lang = 'tr'
    expect(ctx.measureText('ffi').width).toBeCloseTo(65.792, 3)
  } finally {
    GlobalFonts.remove(key)
  }
})
