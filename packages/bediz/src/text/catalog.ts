import { closeSync, type Dir, type Dirent, opendirSync, openSync, readSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  choose,
  type Face,
  fileStyle,
  readFace,
  type Selection,
  stretches,
  widthClass,
  widths,
} from './face.js'
import type { FontStyle } from './fonts.js'
import { isCollection, mac, member, read, systemFontDir } from './system.js'

type Installed = {
  name: string
  path: string
  index: number
  weight: number
  width: number
  slant: number
  selection: Selection
  actual: Selection
  face?: WeakRef<Face>
}
let catalog: Map<string, { entries: Installed[] }> | undefined

// Only read name and style metadata during discovery. Some system collections
// contain hundreds of megabytes of bitmaps or shared outline tables.
function part(fd: number, at: number, n: number) {
  const b = Buffer.allocUnsafe(n)
  return readSync(fd, b, 0, n, at) === n ? b : undefined
}

const unicode = new TextDecoder('utf-16be')
function family(table: Buffer) {
  if (table.length < 6) return
  const base = table.readUInt16BE(4)
  const end = 6 + 12 * table.readUInt16BE(2)
  if (base < end || base > table.length) return
  let name: string | undefined
  let score = 0
  for (let at = 6; at < end; at += 12) {
    const platform = table.readUInt16BE(at)
    const id = table.readUInt16BE(at + 6)
    const language = table.readUInt16BE(at + 4)
    // Some Apple faces, including Menlo, only have a Mac Roman family.
    const roman = platform === 1 && table.readUInt16BE(at + 2) === 0 && language === 0
    if ((!roman && platform !== 3 && platform !== 0) || (id !== 1 && id !== 16)) continue
    const rank = id + (language === 0x409 ? 2 : Number(roman))
    if (rank <= score) continue
    const n = table.readUInt16BE(at + 8)
    const p = base + table.readUInt16BE(at + 10)
    if (!n || (!roman && n % 2) || p + n > table.length) continue
    name = roman ? table.toString('latin1', p, p + n) : unicode.decode(table.subarray(p, p + n))
    score = rank
  }
  return name
}

function defaultWidth(fvar: Buffer) {
  if (fvar.length < 16 || fvar.readUInt16BE() !== 1) return
  const start = fvar.readUInt16BE(4)
  const stride = fvar.readUInt16BE(10)
  const end = start + fvar.readUInt16BE(8) * stride
  if (start < 16 || stride < 20 || end > fvar.length) return
  for (let at = start; at < end; at += stride) {
    if (fvar.toString('latin1', at, at + 4) !== 'wdth') continue
    const value = fvar.readInt32BE(at + 8)
    if (value >= fvar.readInt32BE(at + 4) && value <= fvar.readInt32BE(at + 12)) return value / 65536
  }
}

function inspect(fd: number, offset: number, path: string, index: number): Installed | undefined {
  const header = part(fd, offset, 12)
  if (!header || header.readUInt16BE(4) > 256) return
  const tables = part(fd, offset + 12, 16 * header.readUInt16BE(4))
  if (!tables) return
  let name: string | undefined
  let head = 0
  let bitmapHeader = false
  let axisWidth: number | undefined
  let weight: number | undefined,
    width = 5,
    slant = 0
  for (let at = 0; at < tables.length; at += 16) {
    const tag = tables.toString('latin1', at, at + 4)
    const start = tables.readUInt32BE(at + 8)
    const length = tables.readUInt32BE(at + 12)
    if (tag === 'name' && length <= 1024 * 1024) {
      const b = part(fd, start, length)
      if (b) name = family(b)
    } else if (tag === 'OS/2' && length >= 64) {
      const b = part(fd, start, 64)
      if (!b) continue
      weight = b.readUInt16BE(4)
      width = b.readUInt16BE(6)
      const flags = b.readUInt16BE(62)
      slant = flags & 1 ? 1 : flags & 512 ? 2 : 0
      weight = Math.min(weight, 1000)
      width = Math.min(9, Math.max(1, width))
    } else if (tag === 'head' && length >= 46) {
      head = start
    } else if (tag === 'bhed' && length >= 46) {
      bitmapHeader = true
    } else if (tag === 'fvar' && length <= 1024 * 1024) {
      const b = part(fd, start, length)
      if (b) axisWidth = defaultWidth(b)
    }
  }
  if (!name) return
  if (!head && bitmapHeader) {
    // Apple bitmap strikes have no scalable face style, even with an OS/2 table.
    weight = 0
    width = 1
    slant = 0
  } else if (weight === undefined) {
    // Older TrueType faces use head.macStyle instead of an OS/2 table.
    const flags = (head && part(fd, head + 44, 2)?.readUInt16BE()) || 0
    weight = flags & 1 ? 700 : 400
    slant = flags & 2 ? 1 : 0
  }
  width = widthClass(axisWidth, width)
  const actual = fileStyle({ weight, width, slant })
  return { name, path, index, weight, width, slant, selection: actual, actual }
}

function scan(directory: string, out: Map<string, { entries: Installed[] }>) {
  // Preserve filesystem order for both families and their styles. readdirSync sorts by filename.
  const files: Dirent[] = []
  let dir: Dir | undefined
  try {
    dir = opendirSync(directory)
    for (let file = dir.readSync(); file; file = dir.readSync()) files.push(file)
  } catch {
    return
  } finally {
    dir?.closeSync()
  }
  for (const file of files) {
    const path = join(directory, file.name)
    if (file.isDirectory()) scan(path, out)
    if (!file.isFile() || !/\.(ttf|otf|ttc|otc)$/i.test(file.name)) continue
    let fd: number | undefined
    try {
      fd = openSync(path, 'r')
      const header = part(fd, 0, 12)
      if (!header) continue
      const count = isCollection(header) ? header.readUInt32BE(8) : 1
      if (count > 64) continue
      const offsets = isCollection(header) ? part(fd, 12, count * 4) : undefined
      for (let i = 0; i < count; i++) {
        const face = inspect(fd, offsets?.readUInt32BE(i * 4) ?? 0, path, i)
        if (!face) continue
        const id = face.name.toLowerCase()
        const family = out.get(id) ?? { entries: [] as Installed[] }
        family.entries.push(face)
        out.set(id, family)
      }
    } catch {
      // A user font can disappear between directory listing and opening.
    } finally {
      if (fd !== undefined) closeSync(fd)
    }
  }
}

export function systemCatalog() {
  if (!catalog) {
    const userDirs = mac
      ? ['/Library/Fonts', join(homedir(), 'Library', 'Fonts')]
      : process.platform === 'win32'
        ? [join(homedir(), 'AppData', 'Local', 'Microsoft', 'Windows', 'Fonts')]
        : ['/usr/local/share/fonts', join(homedir(), '.fonts'), join(homedir(), '.local', 'share', 'fonts')]
    catalog = new Map()
    for (const dir of [systemFontDir, ...userDirs]) scan(dir, catalog)
  }
  return catalog
}

export function clearCatalog() {
  catalog = undefined
}

export function selectInstalled(name: string, style: FontStyle) {
  const family = systemCatalog().get(name)
  if (!family) return
  return choose(family, widths[stretches.indexOf(style.stretch)], style.angle, style.weight, true)
}

function bytes(selected: Installed) {
  const data = read(selected.path)
  return data && isCollection(data) ? member(data, selected.index) : data
}

export function catalogFace(name: string, style: FontStyle) {
  const selected = selectInstalled(name, style)
  if (!selected) return
  const cached = selected.face?.deref()
  if (cached) return cached
  const data = bytes(selected)
  const face = data && readFace(data)
  if (face) selected.face = new WeakRef(face)
  return face
}
