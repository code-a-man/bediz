import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import { Worker } from 'node:worker_threads'
import { insertMetadata, type Metadata } from '../export/metadata.js'
import { nativePackages, nativeTarget } from './target.js'

export interface Command {
  op: string
  args: number[]
  text: string
}
export interface Job {
  png?: boolean
  commands: Buffer
  resources: Buffer[]
  face?: number
  metadata?: Metadata
  record?: { key: string; slot: number }[]
}
export interface ImageMetadata {
  resolution?: number
  title?: string
  author?: string
  description?: string
  copyright?: string
  software?: string
  comment?: string
}
export interface PngEncodeOptions extends ImageMetadata {
  compressionLevel?: number
  filters?: number
}
export interface JpegEncodeOptions extends ImageMetadata {
  quality?: number
}
export const ChromaSubsampling = { Yuv444: 0, Yuv422: 1, Yuv420: 2, Yuv400: 3 } as const
export type ChromaSubsampling = (typeof ChromaSubsampling)[keyof typeof ChromaSubsampling]
export interface AvifConfig {
  quality?: number
  alphaQuality?: number
  speed?: number
  threads?: number
  chromaSubsampling?: ChromaSubsampling
}
export type EncodeFormat = 'png' | 'jpeg' | 'webp' | 'avif' | 'gif'
export type EncodeOptions = PngEncodeOptions | JpegEncodeOptions | AvifConfig | number
export type Format =
  | EncodeFormat
  | 'streamNext'
  | 'streamCancel'
  | 'gifFrame'
  | 'data'
  | 'raw'
  | 'reduce'
  | 'convert'
  | 'decode'
  | 'decodeInto'
  | 'font'
  | 'bidiOrder'
  | 'emoji'
  | 'fontPages'
  | 'fontInstance'
  | 'woff'
  | 'woff2Info'
  | 'woff2'
  | 'collection'
  | 'svg'
  | 'pdfPage'
  | 'pdf'
  | 'svgTile'
  | 'svgSize'
  | 'svgEvents'
  | 'svgRun'
  | 'svgPlace'

function writePoints(view: DataView, offset: number, commands: Command[], start: number, end: number) {
  for (let j = start; j < end; j++, offset += 16) {
    const a = commands[j].args
    view.setFloat64(offset, a[0])
    view.setFloat64(offset + 8, a[1])
  }
  return offset
}

// Path2D fills restore the previous path. A current path is disposable
// only if the next command clears it before any stroke, clip or query.
function polygonRun(commands: Command[], start: number) {
  const path = commands[start].op
  const isolated = path === 'pushPath'
  const stride = isolated ? 3 : 2
  const ends: number[] = []
  let bytes = 0
  let i = start
  while (commands[i]?.op === path && commands[i + 1]?.op === 'moveTo') {
    let j = i + 2
    while (commands[j]?.op === 'lineTo') j++
    if (
      j < i + 4 ||
      commands[j]?.op !== 'closePath' ||
      commands[j + 1]?.op !== 'fill' ||
      commands[j + 1].args.length !== 1 ||
      // A 32-bit polygon header cannot carry the Display P3 color tag.
      commands[j + 1].args[0] > 0xffffffff ||
      commands[j + 2]?.op !== (isolated ? 'popPath' : 'beginPath') ||
      bytes + 8 + (j - i - 1) * 16 > 16_000_000
    )
      break
    bytes += 8 + (j - i - 1) * 16
    ends.push(j)
    i = j + stride
  }
  if (!ends.length) return
  // Each header holds the point count (high bit = evenodd) and RGBA.
  const data = new ArrayBuffer(bytes)
  const view = new DataView(data)
  let offset = 0
  for (const end of ends) {
    const fill = commands[end + 1]
    view.setUint32(offset, (end - start - 1) | (fill.text === 'evenodd' ? 0x80000000 : 0))
    view.setUint32(offset + 4, fill.args[0])
    offset = writePoints(view, offset + 8, commands, start + 1, end)
    start = end + stride
  }
  return { end: i, data }
}

// Keep the original commands for Path2D copies and pending frames.
function packLines(commands: Command[], resources: Buffer[], vector: boolean) {
  let out: Command[] | undefined
  for (let i = 0; i < commands.length; i++) {
    let end = i + 1
    let data: ArrayBuffer | undefined
    if (commands[i].op === 'lineTo') {
      while (commands[end]?.op === 'lineTo') end++
      if (end - i >= 12) {
        data = new ArrayBuffer((end - i) * 16)
        writePoints(new DataView(data), 0, commands, i, end)
      }
    } else if (!vector && (commands[i].op === 'pushPath' || commands[i].op === 'beginPath')) {
      const run = polygonRun(commands, i)
      if (run) {
        data = run.data
        end = run.end
      }
    }
    if (data) {
      if (!out) {
        out = commands.slice(0, i)
        resources = resources.slice()
      }
      const op = commands[i].op === 'lineTo' ? 'lineRun' : 'fillPolygons'
      out.push({ op, args: [resources.length], text: '' })
      resources.push(Buffer.from(data))
    } else if (out) {
      for (let j = i; j < end; j++) out.push(commands[j])
    }
    i = end - 1
  }
  return { commands: out ?? commands, resources }
}

// Only consecutive placements of the same immutable source and crop can
// share a header. Leave the recorded commands intact for snapshots and replay.
function imageRuns(commands: Command[]) {
  let out: Command[] | undefined
  for (let i = 0; i < commands.length; i++) {
    const first = commands[i]
    if (first.op !== 'drawImage') {
      out?.push(first)
      continue
    }
    const a = first.args
    let run: number[] | undefined
    while (commands[i + 1]?.op === 'drawImage') {
      const b = commands[i + 1].args
      if (
        a[0] !== b[0] ||
        a[1] !== b[1] ||
        a[2] !== b[2] ||
        a[3] !== b[3] ||
        a[4] !== b[4] ||
        a[5] !== b[5] ||
        a[6] !== b[6] ||
        a[11] !== b[11]
      )
        break
      out ??= commands.slice(0, i)
      run ??= [...a.slice(0, 7), a[11] ?? 0, a[7], a[8], a[9], a[10]]
      run.push(b[7], b[8], b[9], b[10])
      i++
    }
    out?.push(run ? { op: 'drawImages', args: run, text: '' } : first)
  }
  return out ?? commands
}

// Only the original frame's command array is eligible. Queries, SVG and
// drawCanvas replay the full geometry, even when they share command objects.
type Fill = { start: number; end: number; pop: Command; matrix: number[]; font?: Buffer }
const fills = new WeakMap<Command[], Fill[]>()
const identities = new WeakMap<Command | Buffer, number>()
let nextPath = 0
const masks = new Map<string, Buffer>()
let maskBytes = 0

export function markFill(commands: Command[], start: number, matrix: number[], font?: Buffer) {
  const end = commands.length - 1
  let list = fills.get(commands)
  if (!list) {
    list = []
    fills.set(commands, list)
  }
  if (list.length < 128) list.push({ start, end, pop: commands[end], matrix, font })
}

function remember(key: string, data: Buffer) {
  // Results can arrive twice when concurrent snapshots miss the same mask.
  // A one-byte rejection also occupies a slot, so limit both bytes and keys.
  if (masks.has(key)) return
  for (const [oldest, value] of masks) {
    if (masks.size < 512 && maskBytes + data.length <= 1024 * 1024) break
    masks.delete(oldest)
    maskBytes -= value.length
  }
  masks.set(key, data)
  maskBytes += data.length
}

// Apply replacements in command order, retaining original path objects for
// future edits, queries and vector output. A later stroke of the same path
// can replace popPath, in which case that entire group stays intact.
function prepareFills(w: number, h: number, commands: Command[], resources: Buffer[], list: Fill[]) {
  let out: Command[] | undefined
  let record: Job['record']
  let cursor = 0
  let previous: number[] | undefined
  let transform = ''
  for (const { start, end, matrix, pop, font } of list) {
    if (commands[end] !== pop) continue
    const last = font ?? commands[end - 2]
    const id = identities.get(last)
    if (!id) {
      identities.set(last, ++nextPath)
      continue
    }
    const paint = font ? pop : commands[end - 1]
    const color = font ? paint.args[15] : paint.args[0]
    if (previous !== matrix) {
      transform = [w, h, ...matrix].join(',')
      previous = matrix
    }
    // The font identity covers the immutable face. Text, layout, pen and
    // color determine the exact coverage, including the black-ink blend rule.
    const key = font
      ? JSON.stringify([id, transform, paint.args, paint.text])
      : `${id},${transform},${paint.text === 'evenodd'}`
    const mask = masks.get(key)
    if (mask?.length === 1) continue
    if (!out) {
      out = []
      resources = resources.slice()
    }
    const slot = resources.length
    const stop = mask || font ? start : end - 1
    for (let i = cursor; i < stop; i++) out.push(commands[i])
    if (mask) {
      resources.push(mask)
      // Adjacent masks occupy consecutive slots. Only colors vary within a run.
      const prior = out.at(-1)
      if (prior?.op === 'replayFill') prior.args.push(color)
      else out.push({ op: 'replayFill', args: [slot, color], text: '' })
      cursor = end + 1
    } else {
      record ??= []
      record.push({ key, slot })
      resources.push(Buffer.alloc(1))
      if (font) out.push({ op: 'recordStrokeText', args: [...paint.args, slot], text: paint.text })
      else out.push({ op: 'recordFill', args: [color, slot], text: paint.text })
      cursor = font ? end + 1 : end
    }
  }
  if (out) for (let i = cursor; i < commands.length; i++) out.push(commands[i])
  return { commands: out ?? commands, resources, record }
}

function avifArgs(options: EncodeOptions | undefined) {
  const cfg = typeof options === 'object' && options !== null ? (options as AvifConfig) : undefined
  const rawQuality = typeof options === 'number' ? options : cfg?.quality
  const quality = typeof rawQuality === 'number' ? Math.min(100, rawQuality >>> 0) : 80
  const alphaQuality =
    typeof cfg?.alphaQuality === 'number' ? Math.min(100, cfg.alphaQuality >>> 0) : quality >= 100 ? 100 : 90
  const speed = typeof cfg?.speed === 'number' ? Math.min(10, cfg.speed >>> 0) : 5
  const rawThreads = typeof cfg?.threads === 'number' ? cfg.threads >>> 0 : 0
  const threads =
    rawThreads > 0
      ? Math.min(64, rawThreads)
      : Math.max(1, Math.min(64, os.availableParallelism?.() ?? os.cpus().length))
  const rawChroma = typeof cfg?.chromaSubsampling === 'number' ? cfg.chromaSubsampling | 0 : 0
  const chroma = rawChroma >= 0 && rawChroma <= 3 ? rawChroma : 0
  return [quality, alphaQuality, speed, threads, chroma]
}

function webpQuality(options: EncodeOptions | undefined) {
  const raw = typeof options === 'number' ? options : (options as JpegEncodeOptions | undefined)?.quality
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 92
  return Math.max(0, Math.min(100, raw)) + 0
}

export function job(
  w: number,
  h: number,
  commands: Command[],
  resources: Buffer[],
  format: Format,
  options?: EncodeOptions,
  read?: number[] | 'snapshot',
  stream?: number,
): Job {
  const png = format === 'png' ? (options as PngEncodeOptions | undefined) : undefined
  let level = format === 'svg' && typeof options === 'number' ? options : (png?.compressionLevel ?? 6)
  if (format === 'jpeg') {
    const q = typeof options === 'number' ? options : (options as JpegEncodeOptions)?.quality
    level = typeof q === 'number' ? Math.max(1, Math.min(100, q >>> 0)) : 92
  }
  if (format === 'gif') level = typeof options === 'number' ? Math.min(30, Math.max(1, options)) : 10
  const filters = png?.filters ?? 248
  let record: Job['record']
  const vector = format === 'svg' || format === 'pdfPage'
  const list = vector ? undefined : fills.get(commands)
  if (list) {
    const prepared = prepareFills(w, h, commands, resources, list)
    commands = prepared.commands
    resources = prepared.resources
    record = prepared.record
  }
  if (commands.length >= 32) {
    const packed = packLines(commands, resources, vector)
    commands = packed.commands
    resources = packed.resources
  }
  // Large text readbacks are often mostly transparent. Give the synchronous
  // renderer fresh zeroed storage so it can leave blank pages untouched.
  const sparse =
    read === 'snapshot' ||
    (format === 'raw' &&
      commands[0]?.op !== 'float16' &&
      commands[1]?.op !== 'float16' &&
      read?.length === 4 &&
      read[0] === 0 &&
      read[1] === 0 &&
      read[2] === w &&
      read[3] === h &&
      w * h >= 65536 &&
      w * h <= 4194304 &&
      (commands.some((c) => c.op === 'font') ||
        // Bitmap glyphs are recorded as small images, without a font command.
        (commands.length > 0 &&
          commands.every((c) => c.op === 'drawImage' && c.args[9] * c.args[10] < (w * h) / 8))))
  if (sparse) {
    commands = commands.concat({ op: 'readInto', args: [resources.length], text: '' })
    const output =
      read === 'snapshot' ? Buffer.from(new SharedArrayBuffer(w * h * 4)) : Buffer.alloc(w * h * 4)
    resources = [...resources, output]
  } else if (read) commands = commands.concat({ op: 'read', args: read, text: '' })
  // Keep one bounded glyph cache per isolate, keyed by immutable font identity.
  // Give Blood a private output slot so drawing commands and assets stay immutable.
  const index = vector || sparse ? -1 : commands.findIndex((c) => c.op === 'font')
  const face = commands[index]?.args[0]
  if (face !== undefined) {
    commands = commands.slice()
    commands[index] = { ...commands[index], args: [face, resources.length] }
    resources = [...resources, Buffer.from([0])]
  }
  let out =
    resources.length && commands.length > 1 && commands.some((c) => c.op === 'drawImage')
      ? imageRuns(commands)
      : commands
  if (stream !== undefined) {
    if (format === 'webp') level = webpQuality(options)
    out = out.concat({ op: 'codec', text: format, args: [stream] })
  } else if (format === 'avif' || format === 'webp') {
    const args = format === 'avif' ? avifArgs(options) : [webpQuality(options)]
    out = out.concat({ op: 'codec', text: '', args })
  }
  const request = {
    w,
    h,
    commands: out,
    format: stream === undefined ? format : 'stream',
    level:
      Number.isInteger(level) &&
      level >= 0 &&
      level <= (format === 'jpeg' || format === 'gif' || format === 'webp' ? 100 : 9)
        ? level
        : 6,
    filters: Number.isInteger(filters) && filters > 0 && filters <= 248 && filters % 8 === 0 ? filters : 248,
  }
  return {
    commands: Buffer.from(JSON.stringify(request)),
    resources,
    face,
    record,
    png: request.format === 'png',
  }
}

let glyphs: { font: Buffer; masks: Buffer } | undefined
function loadBinding(): {
  render(input: Buffer, assets: Buffer[] | Buffer): Buffer
  encodePng(input: Buffer, assets: Buffer[]): Promise<Buffer>
  fontStore(): number
  fontStore(version: number): Buffer | 0
  fontStore(version: number, snapshot: Buffer): number
} {
  const target = nativeTarget()
  const name = nativePackages[target]
  if (!name) throw new Error(`Unsupported Bediz platform: ${target}`)
  const require = createRequire(import.meta.url)
  const local = `./bediz.${target}.node`
  try {
    // Source builds and private local archives contain the addon beside this file.
    if (existsSync(new URL(local, import.meta.url))) return require(local)
    const expected = require('../package.json').version
    const installed = require(`${name}/package.json`).version
    if (installed !== expected) throw new Error(`Expected ${name}@${expected}, found ${installed}.`)
    return require(name)
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code
    if (code !== 'MODULE_NOT_FOUND' && code !== 'ERR_DLOPEN_FAILED') throw cause
    const hint =
      code === 'MODULE_NOT_FOUND'
        ? `Missing ${name}. Reinstall with npm install --include=optional.`
        : 'Check the system ABI and native module architecture.'
    throw Object.assign(new Error(`Cannot load Bediz for ${target}. ${hint}`, { cause }), { code })
  }
}
const binding = loadBinding()
export const fontStore = binding.fontStore
// Tag 1 uses the second argument for eight float32 values. Only this
// fixed-size result stays with the path, regardless of the input size.
export function svgBounds(text: string): Buffer {
  return binding.render(Buffer.from(`\x01${text}`), Buffer.allocUnsafe(32))
}

function loadMasks(input: Job) {
  const font = input.face === undefined ? undefined : input.resources[input.face]
  // Workers receive a structured clone, so compare the actual face on a new buffer.
  if (font && glyphs && (glyphs.font === font || glyphs.font.equals(font))) {
    input.resources[input.resources.length - 1] = glyphs.masks
  }
  return font
}

function saveMasks(input: Job, font: Buffer | undefined) {
  if (input.record) for (const { key, slot } of input.record) remember(key, input.resources[slot])
  if (font) {
    glyphs = { font, masks: input.resources[input.resources.length - 1] }
  }
}

// Like measurement and SVG bounds, coverage only needs a one-byte
// operation tag and its payload. The immutable face stays in resources.
export function fontCoverage(data: Buffer, text: string) {
  return binding.render(Buffer.from(`\x02${text}`), [data])
}

// One-off labels can reuse native glyphs without allocating a whole-line
// mask. Repeated labels go through the regular transform and style key.
const recentLabels = new Set<string>()
function skipTextMasks(commands: Command[]) {
  const list = fills.get(commands)
  if (!list) return true
  const { font, end, pop } = list[0]
  if (list.length !== 1 || !font || commands[end] !== pop) return false
  const first = !identities.has(font)
  if (first) identities.set(font, ++nextPath)
  if (pop.args[11] !== 0 || recentLabels.has(pop.text)) return first
  if (recentLabels.size >= 64) recentLabels.clear()
  recentLabels.add(pop.text)
  return true
}

// A short text-only read has no image packing, streams or encoder
// options. Like the sparse job path, the native renderer owns the glyph
// cache and writes only the occupied rows of a new, zeroed buffer.
export function readFrame(w: number, h: number, commands: Command[], resources: Buffer[]) {
  if (
    commands.length < 32 &&
    commands[0]?.op === 'font' &&
    w * h >= 65536 &&
    w * h <= 4194304 &&
    commands.every((c) => c.op === 'font' || c.op === 'strokeText' || c.op === 'fillText') &&
    skipTextMasks(commands)
  ) {
    const out = commands.concat({ op: 'readInto', args: [resources.length], text: '' })
    const request = { w, h, commands: out, format: 'raw', level: 6, filters: 248 }
    return binding.render(Buffer.from(JSON.stringify(request)), [...resources, Buffer.alloc(w * h * 4)])
  }
  return render(job(w, h, commands, resources, 'raw', undefined, [0, 0, w, h]))
}

export function render(input: Job): Buffer {
  const font = loadMasks(input)
  const result = binding.render(input.commands, input.resources)
  saveMasks(input, font)
  return input.metadata ? insertMetadata(result, input.metadata) : result
}

// Keep a single FIFO per isolate, including streams that share a worker encoder.
let tail = Promise.resolve()
let worker: Worker | undefined
let workerReady = false
let seenSharedImage = false
let clearedBefore = 0

export function clearRenderCaches() {
  binding.render(
    Buffer.from('{"format":"clearReadback","w":0,"h":0,"level":0,"filters":0,"commands":[]}'),
    [],
  )
  masks.clear()
  recentLabels.clear()
  maskBytes = 0
  glyphs = undefined
  // Let pending encodes finish without repopulating the evicted masks.
  clearedBefore = nextId
  worker?.postMessage({ clear: true })
}

export function encodeAsync(input: Job): Promise<Buffer> {
  // Commands are serialized and assets are immutable. Snapshot the list before
  // yielding, since further draws can still append assets to the frame.
  input.resources = input.resources.slice()
  const id = nextId++
  const result = tail.then(async () => {
    if (!input.png) return workerEncode(input, id)
    // Workers can read immutable canvas snapshots without copying their pixels
    // into libuv. Keep the first request and worker startup off the critical path.
    if (input.resources.some((b) => b.byteLength >= 262144 && b.buffer instanceof SharedArrayBuffer)) {
      if (workerReady) return workerEncode(input, id)
      if (seenSharedImage && !worker) startWorker()
      seenSharedImage = true
    }
    const font = loadMasks(input)
    const bytes = await binding.encodePng(input.commands, input.resources)
    if (id >= clearedBefore) saveMasks(input, font)
    return input.metadata ? insertMetadata(bytes, input.metadata) : bytes
  })
  tail = result.then(
    () => {},
    () => {},
  )
  return result
}

function startWorker() {
  const active = new Worker(new URL('./worker.cjs', import.meta.url))
  worker = active
  active.on('message', ({ ready, id, bytes, error, recorded }) => {
    if (ready) {
      if (worker === active) workerReady = true
      return
    }
    const pending = jobs.get(id)
    if (!pending) return
    jobs.delete(id)
    if (recorded && id >= clearedBefore)
      for (const [key, mask] of recorded)
        remember(key, Buffer.from(mask.buffer, mask.byteOffset, mask.byteLength))
    if (error) pending.reject(new Error(error))
    else pending.resolve(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
    if (!jobs.size) active.unref()
  })
  function stop(error: Error) {
    if (worker !== active) return
    worker = undefined
    workerReady = false
    for (const pending of jobs.values()) pending.reject(error)
    jobs.clear()
  }
  active.on('error', stop)
  active.on('exit', (code) => stop(new Error(`Bediz worker exited with code ${code}`)))
  active.unref()
  return active
}

function workerEncode(input: Job, id: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const active = worker ?? startWorker()
    active.postMessage({ id, ...input })
    jobs.set(id, { resolve, reject })
    active.ref()
  })
}
let nextId = 0
const jobs = new Map<number, { resolve: (buf: Buffer) => void; reject: (e: Error) => void }>()
