import { type Dirent, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { job, render } from '../native/binding.js'
import { catalogFace, clearCatalog, selectInstalled, systemCatalog } from './catalog.js'
import {
  type CanvasFontStretch,
  choose,
  descriptors,
  type Face,
  type FontFaceDescriptors,
  type FontVariationAxis,
  fileStyle,
  literal,
  type Selection,
  slants,
  stretches,
  type Variations,
  widths,
} from './face.js'
import { defaults, fontFeatures, syntheticCaps, type TextSettings } from './features.js'
import {
  add,
  addSystemAlias,
  clearPreviousFaces,
  type DeclaredFace,
  type FontKey,
  faces,
  families,
  nodeCanvasKeys,
  paths,
  register,
  rememberPath,
  remove,
  renderer,
  revision,
  sameStyle,
  setSystem,
  showSystem,
  syncFonts,
  systemAliases,
  update,
} from './registry.js'
import { table, tracking } from './sfnt.js'
import { clearSystemCaches, fallback, generic, mac, members, read } from './system.js'

export { FontKey, getTextRenderer, setTextRenderer, type TextRenderer } from './registry.js'

// A node-canvas declaration owns its aliases independently of GlobalFonts,
// even when both APIs register the same font file.
export function registerFont(
  path: string,
  face: { family: string; weight?: string | number; style?: string },
) {
  const family = face?.family
  if (typeof family !== 'string')
    throw new TypeError('registerFont requires a fontFace with a "family" property')
  const { weight, style } = face
  const selection: Partial<Selection> = {}
  if (typeof weight === 'number' || typeof weight === 'string') {
    const parsed = descriptors({ weight })
    if (parsed && String(weight).trim().toLowerCase() !== 'auto') selection.weight = parsed.weight
  }
  if (typeof style === 'string') {
    const parsed = descriptors({ style })
    if (parsed && style.trim().toLowerCase() !== 'auto') selection.angle = parsed.angle
  }
  const bytes = read(path)
  if (
    !bytes ||
    !update(() =>
      register(bytes, family, selection, { declaration: JSON.stringify([path, family, selection]) }),
    )
  ) {
    throw new Error(`Failed to register font from "${path}" with family "${family}"`)
  }
}

export function deregisterAllFonts() {
  update(() => remove(new Set(nodeCanvasKeys.keys())))
}

export function clearFontCaches() {
  clearSystemCaches()
  clearCatalog()
  clearPreviousFaces()
  instances = new WeakMap()
  resolved = new WeakMap()
}

function loadDirectory(dir: string): number {
  let files: Dirent[]
  try {
    files = readdirSync(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  let count = 0
  for (const file of files) {
    const path = join(dir, file.name)
    if (file.isDirectory()) count += loadDirectory(path)
    else if (file.isFile() && /\.(ttf|otf|ttc|woff2?)$/i.test(file.name)) {
      const data = read(path)
      if (!data) continue
      for (const bytes of members(data)) {
        const key = register(bytes)
        if (!key) continue
        rememberPath(path, key)
        count++
      }
    }
  }
  return count
}

function systemCount() {
  let count = 0
  for (const family of systemCatalog().values()) count += family.entries.length
  return count
}

export const GlobalFonts = {
  getFamilies(): Buffer {
    return Buffer.from(JSON.stringify(GlobalFonts.families))
  },
  loadSystemFonts(): number {
    return update(() => {
      setSystem(true)
      return systemCount()
    })
  },
  enableSystemFonts(directories: string[] = []): void {
    GlobalFonts.loadSystemFonts()
    for (const directory of directories) GlobalFonts.loadFontsFromDir(directory)
  },
  get families() {
    syncFonts()
    const listed = new Map<string, { weight: number; width: string; style: string }[]>()
    function list(name: string, face: Pick<Face, 'weight' | 'width' | 'slant'>) {
      const styles = listed.get(name) ?? []
      styles.push({ weight: face.weight, width: stretches[face.width - 1], style: slants[face.slant] })
      listed.set(name, styles)
    }
    if (showSystem) {
      for (const { entries } of systemCatalog().values()) {
        for (const entry of entries) list(entry.name, entry)
      }
      for (const { name, source } of systemAliases.values()) {
        const entry = selectInstalled(source, defaultFont)
        if (entry) list(name, entry)
      }
    }
    for (const { entries } of families.values()) {
      for (const { name, face } of entries) list(name, face)
    }
    return Array.from(listed, ([family, styles]) => ({ family, styles }))
  },
  register(data: Uint8Array, alias?: string, options?: FontFaceDescriptors): FontKey | null {
    const selection = descriptors(options)
    return selection ? update(() => register(data, alias, selection)) : null
  },
  registerFromPath(path: string, alias?: string, options?: FontFaceDescriptors): FontKey | null {
    const selection = descriptors(options)
    if (!selection) return null
    return update(() => {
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
      return data ? register(data, alias, selection, { path }) : null
    })
  },
  has(name: string) {
    syncFonts()
    const id = name.toLowerCase()
    return !!(
      families.get(id)?.entries.some((entry) => entry.name === name) ||
      (showSystem &&
        (systemAliases.get(id)?.name === name ||
          systemCatalog()
            .get(id)
            ?.entries.some((entry) => entry.name === name)))
    )
  },
  setAlias(name: string, alias: string) {
    if (!alias) return false
    return update(() => {
      const family = families.get(name.toLowerCase())
      if (!family) {
        const id = name.toLowerCase()
        const source = systemAliases.get(id)?.source ?? id
        if (!showSystem || !systemCatalog().has(source)) return false
        addSystemAlias(alias, source)
        return true
      }
      add(alias, { ...choose(family, 100, 0, 400, false), installed: false })
      return true
    })
  },
  remove(key: FontKey) {
    return update(() => remove(new Set([key])) > 0)
  },
  removeBatch(keys: FontKey[]) {
    return update(() => remove(new Set(keys)))
  },
  removeAll() {
    return update(() => {
      const n = showSystem ? systemCount() : 0
      if (showSystem) setSystem(false)
      return remove(new Set(faces.keys())) + n
    })
  },
  loadFontsFromDir(dir: string): number {
    return update(() => loadDirectory(dir))
  },
  getVariationAxes(name: string, weight: number, width: number, slant: number): FontVariationAxis[] {
    syncFonts()
    const id = name.toLowerCase()
    const family = families.get(id)
    const face = family
      ? choose(family, widths[width - 1] ?? 100, slant ? 14 : 0, weight, true).face
      : installedFace(id, {
          ...defaultFont,
          weight,
          angle: slant ? 14 : 0,
          stretch: stretches[width - 1] ?? 'normal',
        })
    if (!face) return []
    return face.axes.map((axis) => ({
      ...axis,
    }))
  },
  hasVariations(name: string, weight: number, width: number, slant: number): boolean {
    return GlobalFonts.getVariationAxes(name, weight, width, slant).length > 0
  },
}

// Each recorded command owns an immutable instance of its selected glyphs.
type Instance = { chars?: Set<string>; data: Buffer; units?: Face['units'] & { glyphEx: number } }
let instances = new WeakMap<Face, Map<string, Instance>>()

function axisValues(face: DeclaredFace, style: FontStyle) {
  const limit = (value: number, range?: [number, number]) =>
    range ? Math.max(range[0], Math.min(value, range[1])) : value
  const weight = limit(style.weight, face.descriptors?.weight)
  const angle = limit(style.angle, face.descriptors?.angle)
  return face.axes.map(({ tag, min, max, def }) => {
    const automatic =
      tag === 0x77676874
        ? Math.trunc(weight * 4) / 4
        : tag === 0x77647468
          ? widths[stretches.indexOf(style.stretch)]
          : tag === 0x736c6e74
            ? -Math.trunc(angle * 4) / 4
            : tag === 0x6f70737a && style.settings.fontOpticalSizing === 'auto'
              ? style.size
              : def
    return Math.max(min, Math.min(max, style.variations?.axes.get(tag) ?? automatic))
  })
}

function instance(face: Face, style: FontStyle, text: string) {
  const args = axisValues(face, style)
  const gsub = table(face.data, 'GSUB')
  const variations = gsub && gsub.length >= 14 && gsub.readUInt32BE(0) === 0x10001 && gsub.readUInt32BE(10)
  if (!variations && args.every((v, i) => v === face.axes[i].def)) return
  let cache = instances.get(face)
  if (!cache) {
    cache = new Map()
    instances.set(face, cache)
  }
  // Substitutions depend on the ordered run. "fi" and "if" have identical
  // character sets but can select different glyphs and advances.
  const features = gsub ? fontFeatures(style.settings) : undefined
  const key = args.join(',') + (gsub ? `/${features?.toString('hex') ?? ''}/${text}` : '')
  const previous = cache.get(key)
  if (previous && gsub) return previous
  let chars = previous?.chars
  if (!gsub) {
    for (const char of text) {
      if (chars?.has(char)) continue
      if (!chars || chars === previous?.chars) chars = new Set(chars)
      chars.add(char)
    }
    if (previous && chars === previous.chars) return previous
    if (!chars || chars.size > 1024) chars = new Set(text)
    text = [...chars].join('')
  }
  const op = features ? 'fontInstanceFeatures' : 'fontInstance'
  const resources = features ? [face.data, features] : [face.data]
  const data = render(job(1, 1, [{ op, args, text }], resources, 'fontInstance'))
  const entry: Instance = { chars, data }
  if (data.length <= 1048576 && (chars?.size ?? text.length) <= 1024) {
    cache.delete(key)
    if (cache.size >= 4) cache.delete(cache.keys().next().value as string)
    cache.set(key, entry)
  }
  return entry
}

export type FontStyle = {
  localFace?: Face
  settings: TextSettings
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
  settings: defaults,
  css: '10px sans-serif',
  names: ['sans-serif'],
  size: 10,
  weight: 400,
  angle: 0,
  stretch: 'normal',
}
export type Match = {
  features?: Buffer
  syntheticCaps?: ReturnType<typeof syntheticCaps>
  face: Face
  installed: boolean
  size: number
  tracking: number
  flags: number
  axes?: Buffer
}
let resolved = new WeakMap<FontStyle, { revision: number; face: Face; candidates: Match[] }>()

function installedFace(name: string, style: FontStyle) {
  if (!showSystem) return
  const alias = systemAliases.get(name)
  if (alias) return catalogFace(alias.source, defaultFont)
  if (!generic.has(name)) return catalogFace(name, style)
}

function matchFace(style: FontStyle) {
  syncFonts()
  const cached = resolved.get(style)
  if (cached?.revision === revision) return cached.face
  // A single registered face needs no CSS ranking, system fallback or
  // feature expansion. Keep the same revision check as the general matcher.
  if (
    renderer === 'portable' &&
    style.settings === defaults &&
    style.adjust === undefined &&
    !style.localFace &&
    style.names.length === 1
  ) {
    const name = style.names[0]
    const entries = families.get(name.startsWith('"') ? name.slice(1, -1) : name)?.entries
    if (entries?.length === 1 && !entries[0].installed) {
      const face = entries[0].face
      const flags = synthesis(style, face, false)
      const candidates = [{ face, flags, size: style.size, installed: false, tracking: 0 }]
      resolved.set(style, { revision, face, candidates })
      return face
    }
  }
  return matchFamilies(style)
}

function matchFamilies(style: FontStyle) {
  const candidates: Match[] = []
  const features = fontFeatures(style.settings)
  function include(face: Face, installed: boolean, directory = false) {
    if (candidates.some((m) => m.face === face)) return
    const aspect = installed && candidates.length ? candidates[0].face.units.ex : face.units.ex
    const size =
      style.adjust !== undefined && aspect > 0
        ? Math.floor(Math.min(3.40282328e36, (style.size * style.adjust) / aspect) * 100) / 100
        : style.size
    const grid =
      process.platform === 'linux' &&
      renderer === 'system' &&
      style.settings.textRendering !== 'geometricPrecision'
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
      syntheticCaps: syntheticCaps(face.data, style.settings.fontVariantCaps),
      features,
      face,
      installed,
      size,
      flags,
      axes,
      tracking: directory ? tracking(face.data, size) : 0,
    })
  }
  if (style.localFace) include(style.localFace, false)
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
      const system = fallback(name, style, renderer) ?? installedFace(name, style)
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
const complexScript =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Grantha}\p{Script=Tai_Tham}]/u

// Skip Unicode property expansion for Latin, Greek, Cyrillic and CJK
// ranges that cannot belong to any of the contextual scripts above.
export function needsShaping(text: string) {
  return /[\u0590-\u2fff\ua000-\uabff\ud7a4-\uffff]/.test(text) && complexScript.test(text)
}

export function resolveFont(style: FontStyle, measuring = false, text?: string, face = matchFace(style)) {
  if (!face) throw new Error('No usable OpenType font. Register a font with GlobalFonts.')
  // Contextual shaping can select outlines missing from a compact instance.
  if (!measuring && !face.axes.length && face.data.length <= 1048576) return face.data
  if (text && needsShaping(text)) return face.data
  return resolveInstance(style, measuring, text, face)
}

function resolveInstance(style: FontStyle, measuring: boolean, text: string | undefined, face: Face) {
  if (face.axes.length) {
    const current = instance(face, style, text ?? '')
    if (current) return current.data
  }
  // Shaping needs GSUB and the contextual glyphs omitted from compact snapshots.
  if (resolved.get(style)?.candidates[0]?.features) return face.data
  if (measuring && process.platform === 'linux' && renderer === 'system' && style.angle >= 14)
    return face.data
  const full = measuring ? face.metrics : face.data
  if (!text || face.data.length <= 1048576) return full
  // A Unicode page cannot identify the output glyphs of contextual lookups.
  if (table(face.data, 'GSUB')) return full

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

export function parseFont(input: string, current = defaults): FontStyle | undefined {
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
  let fontVariantCaps: TextSettings['fontVariantCaps'] = 'normal'
  const prefix = []
  for (const part of text.slice(0, match.index).trim().toLowerCase().split(/\s+/)) {
    if (!part || part === 'normal') continue
    if (part === 'small-caps') {
      fontVariantCaps = part
      continue
    }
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
  const settings = current.fontVariantCaps === fontVariantCaps ? current : { ...current, fontVariantCaps }
  return { settings, css, names: names.map((s) => s.toLowerCase()), size, weight, angle, stretch }
}
