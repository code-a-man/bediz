import { job, render } from '../native/binding.js'
import { emoji, emojiClusters } from './emoji-clusters.js'
import { type FontStyle, fontCandidates } from './fonts.js'
import { fontRuns } from './runs.js'
import { table } from './sfnt.js'
import { mac, read } from './system.js'

type Glyph = { data: Buffer; width: number; height: number }
type Run =
  | ReturnType<typeof fontRuns>[number]
  | {
      emoji: Glyph
      advance: number
      ascent: number
      height: number
    }
type Cluster = { segment: string; index: number }
let recent: { text: string; clusters: Cluster[] } | undefined
const strikes = new Map<string, Glyph>()
let bytes = 0
let currentFont: Buffer | undefined
let systemFont: Buffer | null | undefined
const apple = Buffer.alloc(1)

export function clearEmojiCache() {
  strikes.clear()
  bytes = 0
  recent = undefined
  currentFont = undefined
  systemFont = undefined
}

function source(style: FontStyle) {
  if (!mac) {
    for (const { face } of fontCandidates(style)) {
      if (table(face.source, 'CBDT')) return face.source
    }
  }
  if (process.env.DISABLE_SYSTEM_FONTS_LOAD) return
  if (mac) return apple
  if (systemFont === undefined)
    systemFont =
      read('/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf') ??
      read('/usr/share/fonts/noto/NotoColorEmoji.ttf') ??
      null
  return systemFont
}

// Resolve cold strikes together. CBLC line metrics give a candidate cell
// size. The native decoder checks every bitmap and declines variable sizes.
function bitmapBatch(font: Buffer, side: number, clusters: Iterable<Cluster>, strike?: Buffer) {
  const width = strike ? strike[26] : side
  const height = strike ? strike.readInt8(24) - strike.readInt8(25) : side
  if (!width || height <= 0) return
  const stride = width * height * 4
  const missing = new Set<string>()
  const commands = []
  for (const { segment } of clusters) {
    const key = `${side}:${segment}`
    if (strikes.has(key) || missing.has(key)) continue
    missing.add(key)
    commands.push({ op: 'emoji', args: [], text: segment })
    if (missing.size === 16 || (missing.size + 1) * stride > 4 * 1024 * 1024) break
  }
  if (missing.size < 2) return
  const pixels = render(job(width, height, commands, [font], 'emoji'))
  if (pixels.length !== stride * missing.size) return
  if (bytes + pixels.length > 4 * 1024 * 1024 || strikes.size + missing.size > 256) {
    strikes.clear()
    bytes = 0
  }
  let start = 0
  for (const key of missing) {
    const data = pixels.subarray(start, start + stride)
    strikes.set(key, { data, width, height })
    start += stride
  }
  bytes += pixels.length
}

function glyph(font: Buffer, cluster: string, side: number, key: string) {
  // The native renderer decodes embedded strikes before returning to JS.
  const request = job(side, side, [{ op: 'emoji', args: [], text: cluster }], [font], 'emoji')
  const data = render(request)
  if (!data.length) return
  const dimensions = request.resources[1]
  const result: Glyph = mac
    ? { data, width: side, height: side }
    : { data, width: dimensions.readUInt32BE(0), height: dimensions.readUInt32BE(4) }
  if (bytes + result.data.length > 4 * 1024 * 1024 || strikes.size >= 256) {
    strikes.clear()
    bytes = 0
  }
  bytes += result.data.length
  strikes.set(key, result)
  return result
}

// Match complete emoji sequences before selecting outline fonts so flags,
// variation selectors and skin tones retain one advance per cluster.
export function canvasRuns(
  style: FontStyle,
  text: string,
  measuring: boolean,
  rtl: boolean,
  joinWords = false,
): Run[] {
  // The keycap, variation selectors and default emoji presentations
  // all require at least one UTF-16 code unit above U+1FFF.
  if (!style.size || !/[\u2000-\uffff]/.test(text) || !emoji.test(text))
    return fontRuns(style, text, measuring, rtl, joinWords)
  return emojiRuns(style, text, measuring, rtl)
}

function emojiRuns(style: FontStyle, text: string, measuring: boolean, rtl: boolean): Run[] {
  const font = source(style)
  if (!font) return fontRuns(style, text, measuring, rtl)
  // A CBDT strike has its own pixels per em and horizontal baseline.
  const strike = mac ? undefined : table(font, 'CBLC')
  if (strike && (strike.length < 56 || !strike[52] || !strike[53]))
    return fontRuns(style, text, measuring, rtl)
  if (currentFont !== font) {
    strikes.clear()
    bytes = 0
    currentFont = font
  }
  // The batch lookup, stroke and fill can share Unicode boundaries. Keep
  // just the last short label, independent of font, size and glyph storage.
  let clusters: Cluster[] | undefined
  let batch = mac || (process.platform === 'linux' && !!strike)
  if (batch && text.length <= 256) {
    if (recent?.text !== text) recent = { text, clusters: [...emojiClusters(text)] }
    clusters = recent.clusters
  }
  const parts: Run[] = []
  const side = mac ? Math.min(512, Math.ceil(style.size)) : 1
  let pos = 0
  for (const { index, segment } of clusters ?? emojiClusters(text)) {
    const key = `${side}:${segment}`
    let image = strikes.get(key)
    if (!image && batch) {
      // Look ahead only once, even if a cluster needs outline fallback.
      batch = false
      if (index + segment.length < text.length) {
        bitmapBatch(font, side, clusters ?? emojiClusters(text.slice(index)), strike)
        image = strikes.get(key)
      }
    }
    image ??= glyph(font, segment, side, key)
    if (!image) continue
    if (index > pos)
      for (const run of fontRuns(style, text.slice(pos, index), measuring, rtl)) parts.push(run)
    const advance = strike ? Math.round((style.size * image.width * 64) / strike[52]) / 64 : style.size
    const ascent = strike ? (style.size * strike.readInt8(24)) / strike[53] : style.size
    const height = strike ? (style.size * image.height) / strike[53] : style.size
    parts.push({ emoji: image, advance, ascent, height })
    pos = index + segment.length
  }
  if (!pos) return fontRuns(style, text, measuring, rtl)
  if (pos < text.length) for (const run of fontRuns(style, text.slice(pos), measuring, rtl)) parts.push(run)
  return parts
}
