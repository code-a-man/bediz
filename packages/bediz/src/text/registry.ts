import { deserialize, serialize } from 'node:v8'
import { fontStore } from '../native/binding.js'
import { type Face, fileStyle, readFace, type Selection } from './face.js'
import { bitmapMetrics, metricsOnly } from './sfnt.js'
import { isCollection, member } from './system.js'

let sequence = 0
export class FontKey {
  readonly #id: number
  constructor(id = ++sequence) {
    this.#id = id
  }
  get typefaceId() {
    return this.#id
  }
}
type Entry = { face: Face; selection: Selection; actual: Selection; key: FontKey; installed: boolean }
export type DeclaredFace = Face & { descriptors?: Partial<Selection> }
type Family = { entries: (Entry & { name: string })[] }
export const families = new Map<string, Family>()
export const faces = new Map<FontKey, Face>()
const installedKeys = new Set<FontKey>()
export const paths = new Map<string, FontKey>()
export const nodeCanvasKeys = new Map<FontKey, string>()
export let revision = 0

export type TextRenderer = 'portable' | 'system'
export let renderer: TextRenderer = 'portable'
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

export function rememberPath(path: string, key: FontKey) {
  if (paths.has(path)) return
  paths.set(path, key)
  revision++
}

function registeredByPath(key: FontKey) {
  for (const owner of paths.values()) if (owner === key) return true
  return false
}

export function sameStyle(a: Selection, b: Selection) {
  return (['width', 'angle', 'weight'] as const).every(
    (key) => a[key][0] === b[key][0] && a[key][1] === b[key][1],
  )
}

export function add(name: string, entry: Entry) {
  if (!name) return
  const id = name.toLowerCase()
  const family: Family = families.get(id) ?? { entries: [] }
  // Repeating the active registration does not change the matching order.
  const last = family.entries.at(-1)
  if (
    last?.key === entry.key &&
    last.name === name &&
    last.face === entry.face &&
    last.installed === entry.installed &&
    sameStyle(last.selection, entry.selection)
  )
    return
  const index = family.entries.findIndex((e) => e.key === entry.key && e.name === name)
  if (index >= 0) family.entries.splice(index, 1)
  family.entries.push({ ...entry, name })
  families.set(id, family)
  revision++
}

function registrationBytes(data: Uint8Array) {
  // Extracting a collection member already returns an owned snapshot.
  // Avoid copying every other member into a temporary shared buffer.
  if (Buffer.isBuffer(data) && isCollection(data)) return member(data, 0)
  // The registration snapshot is private and immutable. Sending it to
  // the encoder worker must not clone the entire font for every frame.
  const copy = Buffer.from(new SharedArrayBuffer(data.byteLength))
  copy.set(data)
  return isCollection(copy) ? member(copy, 0) : copy
}

function parse(data: Uint8Array) {
  let face: Face | undefined
  const bytes = registrationBytes(data)
  if (bytes) {
    const bitmap = bitmapMetrics(bytes)
    face = readFace(bitmap ?? bytes, !bitmap)
    if (bitmap && face) face.source = bytes
    if (!face) {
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

  return face
}

export function clearPreviousFaces() {
  previous = new WeakMap()
}

// A recording can still own the font after remove(). Reuse its immutable
// bytes on registration of the same unchanged buffer, without retaining it.
let previous = new WeakMap<Uint8Array, WeakRef<Face>>()
export function register(
  data: Uint8Array,
  alias?: string,
  selection?: Partial<Selection>,
  origin?: { declaration: string } | { path: string },
) {
  const declaration = origin && 'declaration' in origin ? origin.declaration : undefined
  const path = origin && 'path' in origin ? origin.path : undefined
  let face = previous.get(data)?.deref()
  if (!face?.source.equals(data)) face = undefined
  let key: FontKey | undefined
  for (const [id, f] of faces) {
    if (f === face || (f.source.length === data.length && f.source.equals(data))) {
      // A file registration owns its aliases even when a buffer has identical bytes.
      // Repeated file registrations already resolve by path in registerFromPath.
      if (
        installedKeys.has(id) !== !selection ||
        nodeCanvasKeys.get(id) !== declaration ||
        path !== undefined ||
        (selection && !declaration && registeredByPath(id))
      ) {
        face = f
        continue
      }
      key = id
      face = f
      break
    }
  }
  if (!face) {
    face = parse(data)
  }
  if (!face || (!face.family && !alias)) return null
  if (renderer === 'system' && face.metricsOnly) return null
  previous.set(data, new WeakRef(face))
  key ??= new FontKey()
  faces.set(key, face)
  if (!selection) installedKeys.add(key)
  if (declaration) nodeCanvasKeys.set(key, declaration)
  if (path !== undefined) rememberPath(path, key)
  const actual = fileStyle(face)
  // Keep the source and its axis metadata unchanged for independent registrations.
  const selected: DeclaredFace = declaration && face.axes.length ? { ...face, descriptors: selection } : face
  const entry = { key, face: selected, actual, selection: { ...actual, ...selection }, installed: !selection }
  if (!declaration || !alias) add(face.family, entry)
  if (alias) add(alias, entry)
  return key
}

export function remove(keys: Set<FontKey>) {
  let count = 0
  for (const key of keys) if (faces.delete(key)) count++
  if (!count) return 0
  for (const key of keys) {
    installedKeys.delete(key)
    nodeCanvasKeys.delete(key)
  }
  for (const [path, key] of paths) if (keys.has(key)) paths.delete(path)
  for (const [id, family] of families) {
    family.entries = family.entries.filter((e) => !keys.has(e.key))
    if (!family.entries.length) families.delete(id)
  }
  revision++
  return count
}

// Explicit registrations are shared by Node environments in this process.
// Only immutable source bytes and style descriptors cross isolate boundaries.
// Parsed glyphs, system files and JS object identities stay in their owner.
const defaultSystem = !process.env.DISABLE_SYSTEM_FONTS_LOAD
let systemOverride: boolean | undefined
export let showSystem = defaultSystem
// An alias points at an installed family, without registering a second
// copy of its default face or shipping the whole font to every worker.
export const systemAliases = new Map<string, { name: string; source: string }>()
export function addSystemAlias(name: string, source: string) {
  systemAliases.set(name.toLowerCase(), { name, source })
  revision++
}

export function setSystem(enabled: boolean) {
  if (systemOverride === enabled) return
  systemOverride = enabled
  if (!enabled) systemAliases.clear()
  showSystem = enabled
  revision++
}

function snapshot() {
  return {
    sequence,
    systemOverride,
    aliases: Array.from(systemAliases),
    faces: Array.from(faces, ([key, face]) => ({
      id: key.typefaceId,
      source: face.source,
      installed: installedKeys.has(key),
      declaration: nodeCanvasKeys.get(key),
    })),
    paths: Array.from(paths, ([path, key]) => ({ path, id: key.typefaceId })),
    families: Array.from(families.values(), ({ entries }) =>
      entries.map(({ name, key, selection, installed, face }) => ({
        name,
        id: key.typefaceId,
        selection,
        installed,
        descriptors: (face as DeclaredFace).descriptors,
      })),
    ),
  }
}

function restore(state: ReturnType<typeof snapshot>, savedFaces: Map<FontKey, Face>) {
  const old = new Map(Array.from(savedFaces, ([key, face]) => [key.typefaceId, { key, face }]))
  const keys = new Map<number, FontKey>()
  sequence = state.sequence
  systemOverride = state.systemOverride
  showSystem = systemOverride ?? defaultSystem
  systemAliases.clear()
  for (const [id, alias] of state.aliases) systemAliases.set(id, alias)
  faces.clear()
  installedKeys.clear()
  nodeCanvasKeys.clear()
  paths.clear()
  families.clear()
  revision++
  for (const { id, source, installed, declaration } of state.faces) {
    const saved = old.get(id)
    const key = saved?.key ?? new FontKey(id)
    const face = saved?.face.source.equals(source) ? saved.face : parse(source)
    if (!face) continue
    keys.set(id, key)
    faces.set(key, face)
    if (installed) installedKeys.add(key)
    if (declaration) nodeCanvasKeys.set(key, declaration)
  }
  for (const { path, id } of state.paths) {
    const key = keys.get(id)
    if (key) paths.set(path, key)
  }
  for (const entries of state.families) {
    for (const { id, name, selection, installed, descriptors } of entries) {
      const key = keys.get(id)
      const face = key && faces.get(key)
      if (!key || !face) continue
      const selected: DeclaredFace = descriptors ? { ...face, descriptors } : face
      add(name, { key, face: selected, selection, actual: fileStyle(face), installed })
    }
  }
}

let generation = 0
export function syncFonts(savedFaces = faces) {
  let current = fontStore()
  while (current !== generation) {
    if (!current) {
      restore(
        { sequence: 0, systemOverride: undefined, aliases: [], faces: [], paths: [], families: [] },
        savedFaces,
      )
      generation = 0
      return
    }
    const bytes = fontStore(current)
    if (bytes) {
      restore(deserialize(bytes), savedFaces)
      generation = current
      return
    }
    current = fontStore()
  }
}

export function update<T>(change: () => T): T {
  syncFonts()
  for (;;) {
    const before = revision
    // Keep original keys alive if a removal has to be retried or rolled back.
    const savedFaces = new Map(faces)
    try {
      const result = change()
      if (before === revision) return result
      const next = fontStore(generation, serialize(snapshot()))
      if (next) {
        generation = next
        return result
      }
    } catch (error) {
      generation = -1
      syncFonts(savedFaces)
      throw error
    }
    syncFonts(savedFaces)
  }
}
