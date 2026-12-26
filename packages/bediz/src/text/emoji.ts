import { job, render } from '../native/binding.js'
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
const strikes = new Map<string, Glyph>()
let bytes = 0
let currentFont: Buffer | undefined
let systemFont: Buffer | null | undefined
const apple = Buffer.alloc(1)
const emoji = /\p{Emoji_Presentation}|\ufe0f|\u20e3/u
const presentation =
  // biome-ignore lint/complexity/useRegexLiterals: Node 18 cannot parse a v-flag literal
  'unicodeSets' in RegExp.prototype ? new RegExp('\\p{RGI_Emoji}', 'gv') : undefined
let segmenter: Intl.Segmenter | undefined

function* emojiClusters(text: string) {
  if (presentation) {
    for (const match of text.matchAll(presentation))
      if (text[match.index + match[0].length] !== '\ufe0e') yield { segment: match[0], index: match.index }
    return
  }
  // Keep joined emoji together on Node 18, which lacks Unicode string properties.
  segmenter ??= new Intl.Segmenter()
  for (const cluster of segmenter.segment(text))
    if (emoji.test(cluster.segment) && !cluster.segment.includes('\ufe0e')) yield cluster
}

export function clearEmojiCache() {
  strikes.clear()
  bytes = 0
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

function glyph(font: Buffer, cluster: string, size: number) {
  if (currentFont !== font) {
    strikes.clear()
    bytes = 0
    currentFont = font
  }
  const side = mac ? Math.min(512, Math.ceil(size)) : 1
  const key = `${side}:${cluster}`
  const known = strikes.get(key)
  if (known) return known
  const raw = render(job(side, side, [{ op: 'emoji', args: [], text: cluster }], [font], 'emoji'))
  if (!raw.length) return
  let result: Glyph
  if (mac) {
    result = { data: raw, width: side, height: side }
  } else {
    if (
      raw.length < 24 ||
      raw.readUInt32BE(0) !== 0x89504e47 ||
      raw.readUInt32BE(16) > 1024 ||
      raw.readUInt32BE(20) > 1024
    )
      return
    const request = job(1, 1, [], [raw], 'decode')
    try {
      const data = render(request)
      const dimensions = request.resources[1]
      result = { data, width: dimensions.readUInt32BE(0), height: dimensions.readUInt32BE(4) }
    } catch {
      return
    }
  }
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
export function canvasRuns(style: FontStyle, text: string, measuring: boolean, rtl: boolean): Run[] {
  if (!style.size || !emoji.test(text)) return fontRuns(style, text, measuring, rtl)
  const font = source(style)
  if (!font) return fontRuns(style, text, measuring, rtl)
  // A CBDT strike has its own pixels per em and horizontal baseline.
  const strike = mac ? undefined : table(font, 'CBLC')
  if (strike && (strike.length < 56 || !strike[52] || !strike[53]))
    return fontRuns(style, text, measuring, rtl)
  const parts: Run[] = []
  let pos = 0
  for (const { index, segment } of emojiClusters(text)) {
    const image = glyph(font, segment, style.size)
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
