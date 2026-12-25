import { readFileSync } from 'node:fs'
import { job, render } from '../native/binding.js'
import { choose, type Face, fileStyle, readFace, type Selection, stretches, widths } from './face.js'
import type { FontStyle, TextRenderer } from './fonts.js'

export function isCollection(data: Buffer) {
  return data.length >= 12 && data.readUInt32BE(0) === 0x74746366
}
export function member(data: Buffer, index: number) {
  try {
    return render(job(1, 1, [{ op: 'collection', args: [index], text: '' }], [data], 'collection'))
  } catch {
    return
  }
}

export function* members(data: Buffer) {
  if (!isCollection(data)) {
    yield data
    return
  }
  const n = data.readUInt32BE(8)
  if (n > 64) return
  let total = 0
  for (let i = 0; i < n; i++) {
    const bytes = member(data, i)
    if (bytes) {
      total += bytes.length
      if (total > 128 * 1024 * 1024) return
      yield bytes
    }
  }
}
export function read(path: string) {
  try {
    return readFileSync(path)
  } catch {
    return
  }
}

// Only fixed platform font locations are tried. A CSS family is never a path.
export const generic = new Set([
  'sans-serif',
  'serif',
  'cursive',
  'fantasy',
  'monospace',
  'system-ui',
  'math',
])
export const mac = process.platform === 'darwin'
const systemNames = new Map([
  ['sans-serif', 'Arial'],
  ['system-ui', 'Arial'],
  ['serif', 'Times New Roman'],
  ['monospace', 'Courier New'],
  ['cursive', 'Comic Sans MS'],
  ['arial', 'Arial'],
  ['times new roman', 'Times New Roman'],
  ['courier new', 'Courier New'],
  ['courier', 'Courier New'],
  ['apple chancery', 'Apple Chancery'],
  ['stix two math', 'STIXTwoMath'],
  ['verdana', 'Verdana'],
  ['georgia', 'Georgia'],
  ['comic sans ms', 'Comic Sans MS'],
])
const collections = new Map([
  ['times', 'Times'],
  ['helvetica', 'Helvetica'],
  ['helvetica neue', 'HelveticaNeue'],
  ['menlo', 'Menlo'],
  ['hiragino sans', 'ヒラギノ角ゴシック W3'],
  ['hiragino sans gb', 'Hiragino Sans GB'],
  ['apple sd gothic neo', 'AppleSDGothicNeo'],
])
const platformFonts = new Map<string, { face: Face; selection: Selection; actual: Selection }[]>()
function platformFace(name: string, style: FontStyle) {
  const file = collections.get(name)
  if (!file || !mac || process.env.DISABLE_SYSTEM_FONTS_LOAD) return
  let entries = platformFonts.get(file)
  if (!entries) {
    entries = []
    const data = read(`/System/Library/Fonts/${file}.ttc`)
    if (data)
      for (const bytes of members(data)) {
        const face = readFace(bytes)
        if (!face || face.family.startsWith('.')) continue
        const actual = fileStyle(face)
        entries.push({ face, actual, selection: actual })
      }
    platformFonts.set(file, entries)
  }
  return entries.length
    ? choose({ entries }, widths[stretches.indexOf(style.stretch)], style.angle, style.weight, true).face
    : undefined
}
const system = new Map<string, Face | null>()
function installed(name: string, bold: boolean, italic: boolean) {
  const family = systemNames.get(name)
  if (!family || process.env.DISABLE_SYSTEM_FONTS_LOAD) return
  const variant = bold ? (italic ? 'Bold Italic' : 'Bold') : italic ? 'Italic' : 'Regular'
  const key = family + variant
  const cached = system.get(key)
  if (cached !== undefined) return cached ?? undefined
  const fallback = family === 'Courier New' ? 'Mono' : family === 'Times New Roman' ? 'Serif' : 'Sans'
  const dejavu = fallback === 'Mono' ? 'SansMono' : fallback
  const suffix = variant === 'Regular' ? '' : `-${variant.replace(' ', '')}`
  const files = mac
    ? [
        family === 'STIXTwoMath'
          ? '/System/Library/Fonts/Supplemental/STIXTwoMath.otf'
          : `/System/Library/Fonts/Supplemental/${family}${variant === 'Regular' ? '' : ` ${variant}`}.ttf`,
      ]
    : [
        '/usr/share/fonts/truetype/liberation2/Liberation' +
          fallback +
          '-' +
          variant.replace(' ', '') +
          '.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVu' +
          dejavu +
          (dejavu === 'Serif' ? suffix : suffix.replace('Italic', 'Oblique')) +
          '.ttf',
      ]
  for (const path of files) {
    const data = read(path)
    const face = data && readFace(data)
    if (face) {
      system.set(key, face)
      return face
    }
  }
  system.set(key, null)
  return
}

export function fallback(name: string, style: FontStyle, renderer: TextRenderer) {
  if (mac) {
    if (name === 'math') name = 'stix two math'
    if (renderer === 'system') {
      if (name === 'serif') name = 'times'
      if (name === 'cursive') name = 'apple chancery'
      if (name === 'monospace') name = 'menlo'
    }
    if (collections.has(name)) return platformFace(name, style)
  }
  return installed(name, style.weight >= 600, style.angle !== 0)
}
