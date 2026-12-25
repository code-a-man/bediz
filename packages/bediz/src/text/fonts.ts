import { type Dirent, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { job, render } from '../native/binding.js'
import {
  type CanvasFontStretch,
  choose,
  descriptors,
  type Face,
  type FontFaceDescriptors,
  type FontVariationAxis,
  fileStyle,
  literal,
  readFace,
  type Selection,
  slants,
  stretches,
  type Variations,
  widths,
} from './face.js'
import { metricsOnly, tracking } from './sfnt.js'
import { fallback, generic, isCollection, mac, member, members, read } from './system.js'

let sequence = 0
export class FontKey {
  readonly #id = ++sequence
  get typefaceId() {
    return this.#id
  }
}
type Entry = { face: Face; selection: Selection; actual: Selection; key: FontKey; installed: boolean }
type Family = { entries: (Entry & { name: string })[] }
const families = new Map<string, Family>()
const faces = new Map<FontKey, Face>()
const installedKeys = new Set<FontKey>()
const paths = new Map<string, FontKey>()
let revision = 0

function add(name: string, entry: Entry) {
  if (!name) return
  const id = name.toLowerCase()
  const family: Family = families.get(id) ?? { entries: [] }
  const index = family.entries.findIndex((e) => e.key === entry.key && e.name === name)
  if (index >= 0) family.entries.splice(index, 1)
  family.entries.push({ ...entry, name })
  families.set(id, family)
  revision++
}

// A recording can still own the font after remove(). Reuse its immutable
// bytes on registration of the same unchanged buffer, without retaining it.
const previous = new WeakMap<Uint8Array, WeakRef<Face>>()
function register(data: Uint8Array, alias?: string, selection?: Selection) {
  let face = previous.get(data)?.deref()
  if (!face?.source.equals(data)) face = undefined
  let key: FontKey | undefined
  for (const [id, f] of faces) {
    if (f === face || (f.source.length === data.length && f.source.equals(data))) {
      if (installedKeys.has(id) !== !selection) {
        face = f
        continue
      }
      key = id
      face = f
      break
    }
  }
  if (!face) {
    const copy = Buffer.from(data)
    const bytes = isCollection(copy) ? member(copy, 0) : copy
    if (bytes) {
      face = readFace(bytes)
      if (!face && renderer === 'portable') {
        const empty = metricsOnly(bytes)
        if (empty) {
          face = readFace(empty)
          if (face) {
            face.source = bytes
            face.metricsOnly = true
          }
        }
      }
    }
  }
  if (!face || (!face.family && !alias)) return null
  if (renderer === 'system' && face.metricsOnly) return null
  previous.set(data, new WeakRef(face))
  key ??= new FontKey()
  faces.set(key, face)
  if (!selection) installedKeys.add(key)
  const actual = fileStyle(face)
  const entry = { key, face, actual, selection: selection ?? actual, installed: !selection }
  add(face.family, entry)
  if (alias) add(alias, entry)
  return key
}

function remove(keys: Set<FontKey>) {
  let count = 0
  for (const key of keys) if (faces.delete(key)) count++
  if (!count) return 0
  for (const key of keys) installedKeys.delete(key)
  for (const [path, key] of paths) if (keys.has(key)) paths.delete(path)
  for (const [id, family] of families) {
    family.entries = family.entries.filter((e) => !keys.has(e.key))
    if (!family.entries.length) families.delete(id)
  }
  revision++
  return count
}

export const GlobalFonts = {
  get families() {
    const listed = new Map<string, { weight: number; width: string; style: string }[]>()
    for (const { entries } of families.values())
      for (const { name, face } of entries) {
        const styles = listed.get(name) ?? []
        styles.push({ weight: face.weight, width: stretches[face.width - 1], style: slants[face.slant] })
        listed.set(name, styles)
      }
    return Array.from(listed, ([family, styles]) => ({ family, styles }))
  },
  register(data: Uint8Array, alias?: string, options?: FontFaceDescriptors): FontKey | null {
    const selection = descriptors(options)
    return selection ? register(data, alias, selection) : null
  },
  registerFromPath(path: string, alias?: string, options?: FontFaceDescriptors): FontKey | null {
    const selection = descriptors(options)
    if (!selection) return null
    const known = paths.get(path)
    if (known) {
      const face = faces.get(known)
      if (!face) return null
      if (alias || options)
        add(alias || face.family, {
          face,
          selection,
          actual: fileStyle(face),
          key: known,
          installed: !!face.metricsOnly,
        })
      return known
    }
    const data = read(path)
    const key = data ? register(data, alias, selection) : null
    if (key) paths.set(path, key)
    return key
  },
  has(name: string) {
    return families.get(name.toLowerCase())?.entries.some((entry) => entry.name === name) ?? false
  },
  setAlias(name: string, alias: string) {
    const family = families.get(name.toLowerCase())
    if (!family || !alias) return false
    add(alias, { ...choose(family, 100, 0, 400, false), installed: false })
    return true
  },
  remove(key: FontKey) {
    return remove(new Set([key])) > 0
  },
  removeBatch(keys: FontKey[]) {
    return remove(new Set(keys))
  },
  removeAll() {
    return remove(new Set(faces.keys()))
  },
  loadFontsFromDir(dir: string): number {
    let files: Dirent[]
    try {
      files = readdirSync(dir, { withFileTypes: true })
    } catch {
      return 0
    }
    let count = 0
    for (const file of files) {
      const path = join(dir, file.name)
      if (file.isDirectory()) count += GlobalFonts.loadFontsFromDir(path)
      else if (file.isFile() && /\.(ttf|otf|ttc|woff2?)$/i.test(file.name)) {
        const data = read(path)
        if (!data) continue
        for (const bytes of members(data)) {
          const key = register(bytes)
          if (!key) continue
          if (!paths.has(path)) paths.set(path, key)
          count++
        }
      }
    }
    return count
  },
  getVariationAxes(name: string, weight: number, width: number, slant: number): FontVariationAxis[] {
    const family = families.get(name.toLowerCase())
    if (!family) return []
    return choose(family, widths[width - 1] ?? 100, slant ? 14 : 0, weight, true).face.axes.map((axis) => ({
      ...axis,
    }))
  },
  hasVariations(name: string, weight: number, width: number, slant: number): boolean {
    return GlobalFonts.getVariationAxes(name, weight, width, slant).length > 0
  },
}

export type TextRenderer = 'portable' | 'system'
let renderer: TextRenderer = 'portable'
export function getTextRenderer(): TextRenderer {
  return renderer
}
export function setTextRenderer(value: TextRenderer) {
  if (value !== 'system' && value !== 'portable') {
    const type = typeof value
    const label =
      type === 'string'
        ? `'${value}'`
        : type === 'symbol'
          ? 'a symbol'
          : type === 'function'
            ? 'a function'
            : value !== null && type === 'object'
              ? 'an object'
              : String(value)
    throw new TypeError(`Invalid text renderer: ${label}, expected 'portable' or 'system'`)
  }
  if (renderer !== value) {
    renderer = value
    revision++
  }
}

// Instances are immutable once recorded. Grow a working character set for
// changing labels, with a fixed byte budget and a small number of axis sets.
type Instance = { chars: Set<string>; data: Buffer; units?: Face['units'] & { glyphEx: number } }
const instances = new WeakMap<Face, Map<string, Instance>>()

function axisValues(face: Face, style: FontStyle) {
  return face.axes.map(({ tag, min, max, def }) => {
    const automatic =
      tag === 0x77676874
        ? Math.trunc(style.weight * 4) / 4
        : tag === 0x77647468
          ? widths[stretches.indexOf(style.stretch)]
          : tag === 0x736c6e74
            ? -Math.trunc(style.angle * 4) / 4
            : tag === 0x6f70737a
              ? style.size
              : def
    return Math.max(min, Math.min(max, style.variations?.axes.get(tag) ?? automatic))
  })
}

function instance(face: Face, style: FontStyle, text: string) {
  // Include the reference glyphs used to fit the cap, x-height and descender zones.
  if (process.platform === 'linux' && renderer === 'system') text += 'Hop'
  const args = axisValues(face, style)
  if (args.every((v, i) => v === face.axes[i].def)) return
  let cache = instances.get(face)
  if (!cache) {
    cache = new Map()
    instances.set(face, cache)
  }
  const key = args.join(',')
  const previous = cache.get(key)
  let chars = previous?.chars
  for (const char of text) {
    if (chars?.has(char)) continue
    if (!chars || chars === previous?.chars) chars = new Set(chars)
    chars.add(char)
  }
  if (previous && chars === previous.chars) return previous
  if (!chars || chars.size > 1024) chars = new Set(text)
  const data = render(
    job(1, 1, [{ op: 'fontInstance', args, text: [...chars].join('') }], [face.data], 'fontInstance'),
  )
  const entry: Instance = { chars, data }
  if (data.length <= 1048576 && chars.size <= 1024) {
    cache.delete(key)
    if (cache.size >= 4) cache.delete(cache.keys().next().value as string)
    cache.set(key, entry)
  }
  return entry
}

export type FontStyle = {
  adjust?: number
  variations?: Variations
  css: string
  size: number
  names: string[]
  weight: number
  angle: number
  stretch: CanvasFontStretch
}
export const defaultFont: FontStyle = {
  css: '10px sans-serif',
  names: ['sans-serif'],
  size: 10,
  weight: 400,
  angle: 0,
  stretch: 'normal',
}
export type Match = {
  face: Face
  installed: boolean
  size: number
  tracking: number
  flags: number
  axes?: Buffer
}
const resolved = new WeakMap<FontStyle, { revision: number; face: Face; candidates: Match[] }>()

function sameStyle(a: Selection, b: Selection) {
  return (['width', 'angle', 'weight'] as const).every(
    (key) => a[key][0] === b[key][0] && a[key][1] === b[key][1],
  )
}

function matchFace(style: FontStyle) {
  const cached = resolved.get(style)
  if (cached?.revision === revision) return cached.face
  const candidates: Match[] = []
  function include(face: Face, installed: boolean, directory = false) {
    if (candidates.some((m) => m.face === face)) return
    const aspect = installed && candidates.length ? candidates[0].face.units.ex : face.units.ex
    const size =
      style.adjust !== undefined && aspect > 0
        ? Math.floor(Math.min(3.40282328e36, (style.size * style.adjust) / aspect) * 100) / 100
        : style.size
    const grid = process.platform === 'linux' && renderer === 'system'
    const flags =
      synthesis(style, face, installed) |
      (installed ? 8 : 0) |
      (fractionalInk() ? 16 : 0) |
      (grid ? 32 | (style.weight >= 600 ? 64 : 0) : 0)
    const axes = fractionalInk() ? Buffer.alloc(face.axes.length * 16) : undefined
    if (axes) {
      axisValues(face, style).forEach((v, i) => {
        axes.writeDoubleLE(face.axes[i].tag, i * 16)
        axes.writeDoubleLE(v, i * 16 + 8)
      })
    }
    candidates.push({
      face,
      installed,
      size,
      flags,
      axes,
      tracking: directory ? tracking(face.data, size) : 0,
    })
  }
  for (const item of style.names) {
    const quoted = item.startsWith('"')
    const name = quoted ? item.slice(1, -1) : item
    const family = families.get(name)
    if (family) {
      let entry = choose(
        family,
        widths[stretches.indexOf(style.stretch)],
        style.angle,
        style.weight,
        !quoted && generic.has(name),
      )
      const original = family.entries.find((e) => e.installed && e.face === entry.face)
      if (original && original.name === entry.name) entry = original
      if (entry.installed && style.names.includes('-webkit-body')) continue
      include(entry.face, entry.installed, entry.installed)
      for (let i = family.entries.length - 1; i >= 0; i--) {
        const other = family.entries[i]
        if (other.face !== entry.face && sameStyle(other.selection, entry.selection))
          include(other.face, other.installed, other.installed)
      }
    } else if (!quoted || !generic.has(name)) {
      const system = fallback(name, style, renderer)
      if (system) include(system, true)
    }
  }
  const face = candidates[0]?.face ?? fallback('serif', style, renderer) ?? faces.values().next().value
  if (face && !candidates.length) include(face, true)
  if (face) resolved.set(style, { revision, face, candidates })
  return face
}

export function fontCandidates(style: FontStyle) {
  matchFace(style)
  return resolved.get(style)?.candidates ?? []
}

function synthesis(style: FontStyle, face: Face, installed: boolean) {
  const italic =
    !face.slant &&
    (installed ? style.angle === 14 : style.angle >= 14) &&
    !face.axes.some((a) => a.tag === 0x736c6e74 || a.tag === 0x6974616c)
  const bold =
    style.weight >= 600 &&
    face.weight < 600 &&
    (!installed || style.weight - face.weight > 200) &&
    !face.axes.some((a) => a.tag === 0x77676874)
  return (italic ? 2 : 0) | (bold ? 4 : 0)
}

export function fractionalInk() {
  return mac && renderer === 'system'
}
export function fontUnits(style: FontStyle) {
  const face = matchFace(style)
  if (!face) return
  let units = face.units
  let glyphEx = face.glyphEx
  if (face.axes.length) {
    const current = instance(face, style, '')
    if (current) {
      if (!current.units) {
        const u = render(job(1, 1, [], [current.data], 'font'))
        const ic = u.readDoubleBE(24)
        current.units = {
          ...units,
          ch: u.readDoubleBE(8),
          ic: ic < 0 ? undefined : ic,
          glyphEx: u.readDoubleBE(32),
        }
      }
      units = current.units
      glyphEx = current.units.glyphEx
    }
  }
  if (fractionalInk()) {
    // The macOS system renderer expands the upper ink edge by 1/64 em for synthetic bold.
    const bold = style.weight >= 600 && face.weight < 600 && !face.axes.some((a) => a.tag === 0x77676874)
    return { ...units, ex: glyphEx ? glyphEx + (bold ? 1 / 64 : 0) : undefined }
  }
  return units
}
export function resolveFont(style: FontStyle, measuring = false, text?: string, face = matchFace(style)) {
  if (!face) throw new Error('No usable OpenType font. Register a font with GlobalFonts.')
  if (face.axes.length) {
    const current = instance(face, style, text ?? '')
    if (current) return current.data
  }
  // Shaping needs GSUB and the contextual glyphs omitted from compact snapshots.
  if (text && /\p{Script=Arabic}/u.test(text)) return face.data
  if (measuring && process.platform === 'linux' && renderer === 'system' && style.angle >= 14)
    return face.data
  const full = measuring ? face.metrics : face.data
  if (!text || face.data.length <= 1048576) return full

  // Keep one immutable snapshot per large face. Recorded commands retain
  // their original bytes when a new Unicode page is needed later.
  const current = face.subset
  if (current && !current.bytes.length) return full
  if (measuring && (!current || current.bytes.length >= full.length)) return full
  let pages = current?.pages ?? []
  for (const char of text) {
    const page = (char.codePointAt(0) ?? 0) >>> 8
    if (pages.includes(page)) continue
    if (measuring || pages.length === 4) return full
    pages = [...pages, page]
  }
  if (current && pages === current.pages) return current.bytes
  const bytes = render(job(1, 1, [{ op: 'fontPages', args: pages, text: '' }], [face.data], 'fontPages'))
  face.subset = { pages, bytes }
  return bytes.length ? bytes : face.data
}

export function parseFont(input: string): FontStyle | undefined {
  const text = input.trim()
  const match = /(?:^|\s)(\d*\.\d+|\d+)(px|em|rem|pt|r?ch|r?cap|r?ic)\s+(.+)$/i.exec(text)
  if (!match) return
  const names = match[3].match(/"[^"]*"|'[^']*'|[^,\s"'][^,]*/g)?.map((part) => {
    const name = part.trim()
    if (!/^['"]/.test(name)) return name
    const raw = name.slice(1, -1)
    return /^[a-z_][\w-]*$/i.test(raw) && !generic.has(raw.toLowerCase()) ? raw : `"${raw}"`
  })
  if (!names?.length) return
  const unit = match[2].toLowerCase()
  let scale = unit === 'em' ? 10 : unit === 'rem' ? 16 : unit === 'pt' ? 96 / 72 : 1
  if (/(ch|cap|ic)$/.test(unit)) {
    const units = fallback('serif', defaultFont, renderer)?.units
    const em = names[0].toLowerCase() === 'monospace' ? 13 : 16
    scale =
      em *
      (unit.startsWith('r') ? 1 : 10 / 16) *
      (unit.endsWith('ch')
        ? (units?.ch ?? 0.5)
        : unit.endsWith('cap')
          ? (units?.cap ?? 0.7)
          : (units?.ic ?? 1))
  }
  const size = Number(match[1]) * scale
  if (!Number.isFinite(size)) return
  let weight = 400,
    angle = 0,
    stretch: CanvasFontStretch = 'normal'
  const prefix = []
  for (const part of text.slice(0, match.index).trim().toLowerCase().split(/\s+/)) {
    if (!part || part === 'normal') continue
    if (stretches.includes(part as CanvasFontStretch)) {
      stretch = part as CanvasFontStretch
      continue
    }
    if (part === 'italic' || part === 'oblique') angle = 14
    if (prefix.at(-1) === 'oblique') {
      const degrees = literal(part)
      if (degrees?.type === 'angle') {
        if (Math.abs(degrees.n) > 90) return
        angle = degrees.n
      }
    }
    if (part === 'bold' || part === 'bolder') weight = 700
    if (part === 'lighter') weight = 100
    if (/^\d+(?:\.\d+)?$/.test(part)) {
      weight = Number(part)
      if (weight < 1 || weight > 1000) return
      if (weight === 400) continue
    }
    prefix.push(part === '700' ? 'bold' : part)
  }
  const css = [...prefix, `${Number(size.toPrecision(6))}px`, names.join(', ')].join(' ')
  return { css, names: names.map((s) => s.toLowerCase()), size, weight, angle, stretch }
}
