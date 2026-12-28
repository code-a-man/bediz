import { fontCoverage, job, render } from '../native/binding.js'
import { systemCatalog } from './catalog.js'
import { type FontStyle, fontCandidates, type Match, needsShaping, resolveFont } from './fonts.js'
import { showSystem } from './registry.js'

const eastAsian = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Bopomofo}\uff01-\uff60]/u
const mac = process.platform === 'darwin'
const japanese = mac
  ? ['hiragino sans']
  : ['yu gothic', 'meiryo', 'ms gothic', 'noto sans cjk jp', 'noto sans jp', 'ipagothic', 'ipapgothic']
const chinese = mac
  ? ['hiragino sans gb']
  : [
      'microsoft yahei',
      'microsoft jhenghei',
      'noto sans cjk sc',
      'noto sans sc',
      'noto sans cjk tc',
      'noto sans tc',
      'wenquanyi zen hei',
    ]
const korean = mac ? ['apple sd gothic neo'] : ['malgun gothic', 'noto sans cjk kr', 'noto sans kr']
const common = mac ? [] : ['droid sans fallback']
const fallbackOrder = {
  ja: [...japanese, ...chinese, ...korean, ...common],
  zh: [...chinese, ...japanese, ...korean, ...common],
  ko: [...korean, ...chinese, ...japanese, ...common],
}

// The primary match changes with the style, renderer and registry revision.
// Keep a selected collection alive across measurement and painting.
const fallbacks = new WeakMap<Match, Map<string, Match[]>>()

function fillEastAsian(style: FontStyle, primary: Match, chars: string[], selected: (Match | undefined)[]) {
  if (!showSystem || process.env.DISABLE_SYSTEM_FONTS_LOAD) return
  const indices = []
  for (let i = 0; i < chars.length; i++) if (!selected[i] && eastAsian.test(chars[i])) indices.push(i)
  if (!indices.length) return
  const missing = indices.map((i) => chars[i]).join('')
  const lang = style.settings.language
  const region =
    lang === 'ko' || lang === 'zh' || lang === 'ja'
      ? lang
      : /\p{Script=Hangul}/u.test(missing)
        ? 'ko'
        : /\p{Script=Bopomofo}/u.test(missing)
          ? 'zh'
          : 'ja'
  let cache = fallbacks.get(primary)
  if (!cache) {
    cache = new Map()
    fallbacks.set(primary, cache)
  }
  // Load one collection at a time and check only the missing CJK scalars.
  let remaining = indices.length
  for (const name of fallbackOrder[region]) {
    if (!mac && !systemCatalog().has(name)) continue
    let matches = cache.get(name)
    if (!matches) {
      matches = fontCandidates({ ...style, localFace: undefined, names: [name] })
      cache.set(name, matches)
    }
    for (const match of matches) {
      const mask = coverage(match, missing)
      for (let i = 0; i < indices.length; i++) {
        const index = indices[i]
        if (selected[index] || !mask[i]) continue
        selected[index] = match
        if (--remaining === 0) return
      }
    }
  }
}

// System fallbacks are only consulted after explicit families run out.
function scriptFonts(style: FontStyle, text: string) {
  const names = []
  if (/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text))
    names.push(...(process.platform === 'darwin' ? ['geeza pro'] : ['noto sans arabic', 'dejavu sans']))
  if (/\p{Script=Devanagari}/u.test(text))
    names.push(process.platform === 'darwin' ? 'kohinoor devanagari' : 'noto sans devanagari')
  return fontCandidates({ ...style, localFace: undefined, names: ['times new roman', ...names] })
}

function script(ch: string) {
  if (/\s/u.test(ch)) return 'space'
  if (/\p{Number}/u.test(ch)) return 'number'
  if (/\p{Script=Devanagari}/u.test(ch)) return 'devanagari'
  if (/\p{Script=Arabic}/u.test(ch)) return 'arabic'
  if (/\p{Script=Hebrew}/u.test(ch)) return 'hebrew'
  if (/[\p{Mark}\u200c\u200d]/u.test(ch)) return
  return 'other'
}

// Cmap membership depends only on the immutable face and scalar. Share
// lookups across accents, fallback runs, and the stroke/fill of a label.
const covered = new WeakMap<Buffer, Map<string, number>>()

function cachedCoverage(cache: Map<string, number>, text: string) {
  const mask = Buffer.allocUnsafe(text.length)
  let i = 0
  for (const char of text) {
    const value = cache.get(char)
    if (value === undefined) return
    mask[i++] = value
  }
  return mask.subarray(0, i)
}

function coverage(match: Match, text: string) {
  const data = match.face.data
  if (text.length > 1024) return fontCoverage(data, text)
  let cache = covered.get(data)
  if (cache) {
    const mask = cachedCoverage(cache, text)
    if (mask) return mask
  } else {
    cache = new Map<string, number>()
    covered.set(data, cache)
  }
  const result = fontCoverage(data, text)
  if (cache.size + result.length > 2048) cache.clear()
  let j = 0
  for (const scalar of text) cache.set(scalar, result[j++])
  return result
}

// Reuse the composition and cmap result for a repeated Latin pair,
// including the following fill or stroke. Other clusters use the full
// matcher, which batches their coverage checks across the line.
const lastAccent = new WeakMap<Buffer, { pair: string; replacement: string }>()

function singleFaceAccents(text: string, candidates: Match[], i: number) {
  const base = text.charCodeAt(i - 1) | 32
  if (base < 97 || base > 122) return composeAccents(text, candidates)
  const pair = text.slice(i - 1, i + 1)
  for (let j = i + 1; j < text.length; j++) {
    const code = text.charCodeAt(j)
    if (code >= 0x300 && code <= 0x36f && (text[j - 1] !== pair[0] || text[j] !== pair[1]))
      return composeAccents(text, candidates)
  }
  const data = candidates[0].face.data
  let cached = lastAccent.get(data)
  if (cached?.pair !== pair) {
    const glyph = pair.normalize('NFC')
    const replacement = glyph.length === 1 && fontCoverage(data, glyph)[0] ? glyph : pair
    cached = { pair, replacement }
    lastAccent.set(data, cached)
  }
  return cached.replacement === pair ? text : text.replaceAll(pair, cached.replacement)
}

// Compose accents before fallback can send the mark to a different face.
// Keep the original sequence when no candidate provides a composed glyph.
function composeAccents(text: string, candidates: Match[]) {
  if (!/[\u0300-\u036f]/.test(text)) return text
  // If every mark follows ASCII, the two expressions match the same
  // clusters. Preserve the Unicode matcher for non-ASCII bases and stacks.
  const accents = /[\u0080-\uffff][\u0300-\u036f]/.test(text)
    ? /\p{Letter}[\u0300-\u036f]+/gu
    : /[A-Za-z][\u0300-\u036f]+/g
  const pairs = new Map<string, string>()
  for (const cluster of text.match(accents) ?? []) {
    const glyph = cluster.normalize('NFC')
    if (glyph.length === 1) pairs.set(cluster, glyph)
  }
  if (!pairs.size) return text
  const glyphs = [...pairs.values()].join('')
  const supported = candidates.map((face) => coverage(face, glyphs))
  let i = 0
  for (const key of pairs.keys()) {
    if (!supported.some((mask) => mask[i])) pairs.delete(key)
    i++
  }
  return text.replace(accents, (cluster) => pairs.get(cluster) ?? cluster)
}

// A matched face is scoped to one style and font registry revision.
// Remember a short single-face result for the following fill or stroke.
// Only cache runs independent of paragraph direction and spacing.
type FaceRun = { match: Match; text: string; data: Buffer }
const lastRun = new WeakMap<Match, { source: string; run: FaceRun }>()

export function directRun(style: FontStyle, text: string, candidates: Match[]) {
  const match = candidates[0]
  if (!match || match.syntheticCaps) return
  const cached = lastRun.get(match)
  if (cached?.source === text) return cached.run
  let run: FaceRun
  // Locate the first accent while checking short Latin, Greek and
  // Cyrillic labels. Hebrew and later scripts use the full range check.
  let simple = candidates.length === 1 && text.length <= 256
  let mark = -1
  for (let i = 0; simple && i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x300) continue
    if (code <= 0x36f && mark < 0) mark = i
    simple = code < 0x590
  }
  // Kana, unified ideographs and Hangul syllables also bypass script
  // splitting. Leave symbols, variation selectors and emoji to canvasRuns.
  if (
    simple ||
    (candidates.length === 1 && !/[\u0590-\u3040\u3100-\u33ff\ua000-\uabff\ud7a4-\uffff]/.test(text))
  ) {
    if (!simple) mark = text.search(/[\u0300-\u036f]/)
    const value = mark < 0 ? text : singleFaceAccents(text, candidates, mark)
    if (!simple && eastAsian.test(value) && coverage(match, value).includes(0)) return
    run = { match, text: value, data: resolveFont(style, false, value, match.face) }
  } else if (ordinaryRTL.test(text) && !coverage(match, text).includes(0)) {
    run = { match, text, data: match.face.data }
  } else return
  if (text.length <= 256 && run.data === match.face.data) lastRun.set(match, { source: text, run })
  return run
}

// Plain Arabic or Hebrew letters form exactly one bidi run, even in an
// LTR paragraph. Keep marks, digits and punctuation on the full path.
const ordinaryRTL = /^(?:[\u05d0-\u05ea]+|[\u0620-\u063f\u0641-\u064a\u0671-\u06d3]+)$/

// The primary face owns the line metrics even when another face supplies
// every outline. Ask Blood for cmap coverage only when there is a choice.
export function fontRuns(style: FontStyle, text: string, measuring: boolean, rtl = false, joinWords = false) {
  const candidates = fontCandidates(style)
  const primary = candidates[0]
  if (!primary) throw new Error('No usable OpenType font. Register a font with GlobalFonts.')
  if (!primary.syntheticCaps) {
    if (ordinaryRTL.test(text)) {
      const covered = coverage(primary, text)
      if (!covered.includes(0)) return [{ match: primary, text, data: primary.face.data }]
      return splitRuns(style, text, measuring, rtl, joinWords, candidates, covered)
    }
    if (candidates.length === 1 && !needsShaping(text)) {
      const mark = text.search(/[\u0300-\u036f]/)
      if (mark >= 0) text = singleFaceAccents(text, candidates, mark)
      if (eastAsian.test(text)) {
        const mask = coverage(primary, text)
        if (mask.includes(0)) return splitRuns(style, text, measuring, rtl, joinWords, candidates, mask)
      }
      return [{ match: primary, text, data: resolveFont(style, measuring, text, primary.face) }]
    }
  }
  return splitRuns(style, text, measuring, rtl, joinWords, candidates)
}

function splitRuns(
  style: FontStyle,
  text: string,
  measuring: boolean,
  rtl: boolean,
  joinWords: boolean,
  candidates: Match[],
  primaryCoverage?: Buffer,
) {
  const primary = candidates[0]
  if (!primaryCoverage) text = composeAccents(text, candidates)
  const run = (match: Match, text: string) => ({
    match,
    text,
    data: resolveFont(style, measuring, text, match.face),
  })
  // When the face lacks the requested caps glyphs, use smaller capitals.
  // Keep the original face as the owner of the line metrics.
  const segments = (face: Match, value: string) => {
    const mode = face.syntheticCaps
    if (!mode || !value) return [run(face, value)]
    const reduced = { ...face, size: Math.round(face.size * 0.7) }
    if (mode === 'all') return [run(reduced, value.toUpperCase())]
    const parts = value.match(/\p{Lowercase}+|\P{Lowercase}+/gu) ?? []
    return parts.map((part) =>
      /\p{Lowercase}/u.test(part) === (mode === 'lower') ? run(reduced, part.toUpperCase()) : run(face, part),
    )
  }
  const complex = needsShaping(text)
  if (!text || (!complex && candidates.length < 2 && !eastAsian.test(text))) return segments(primary, text)
  const chars = [...text]
  const selected: (Match | undefined)[] = new Array(chars.length)
  function choose(match: Match) {
    const mask = match === primary && primaryCoverage ? primaryCoverage : coverage(match, text)
    let missing = false
    for (let i = 0; i < chars.length; i++) {
      if (!selected[i] && mask[i]) selected[i] = match
      if (!selected[i]) missing = true
    }
    return !missing
  }
  if (!candidates.some(choose)) {
    const complete = complex && scriptFonts(style, text).some(choose)
    if (!complete && eastAsian.test(text)) fillEastAsian(style, primary, chars, selected)
  }
  if (complex) {
    // A single directional run can be shaped with its spaces.
    // Keep numbers, mixed scripts, fallback faces and custom spacing on
    // the explicit bidi path. Leave room for UTF-8 in the native shaper.
    if (
      joinWords &&
      !primary.tracking &&
      !primary.syntheticCaps &&
      text.includes(' ') &&
      text.length <= 16384 &&
      selected.every((face) => face === primary) &&
      !/\p{Number}/u.test(text) &&
      (rtl
        ? /^[\p{Script=Arabic}\p{Mark}\p{Join_Control} ]+$/u.test(text) ||
          /^[\p{Script=Hebrew}\p{Mark}\p{Join_Control} ]+$/u.test(text)
        : /^[\p{Script=Devanagari}\p{Mark}\p{Join_Control} ]+$/u.test(text) ||
          /^[\p{Script=Grantha}\p{Mark}\p{Join_Control} ]+$/u.test(text) ||
          // Keep detached vowels with the original word boundary. Joining
          // can change the dotted-circle fallback for an initial mark.
          (/^[\p{Script=Tai_Tham}\p{Mark}\p{Join_Control} ]+$/u.test(text) && !/(?:^| )\p{Mark}/u.test(text)))
    )
      return segments(primary, text)
    // Reorder whole logical runs so ligatures and combining marks stay
    // together. Both measuring and painting use these same visual positions.
    const mixed =
      /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) &&
      /[^\p{Script=Arabic}\p{Script=Hebrew}\p{Mark}\u200c\u200d]/u.test(text)
    const order =
      mixed && text.length <= 16384
        ? render(job(1, 1, [{ op: 'bidiOrder', args: [Number(rtl)], text }], [], 'bidiOrder'))
        : undefined
    const spans = []
    for (let i = 0; i < chars.length; ) {
      const start = i
      const face = selected[i] ?? primary
      const category = script(chars[i++])
      while (i < chars.length) {
        const next = script(chars[i])
        if (next && (next !== category || (selected[i] ?? primary) !== face)) break
        i++
      }
      const position = order?.length ? order.readUInt32BE(start * 4) : start
      spans.push({ face, position, text: chars.slice(start, i).join('') })
    }
    if (order?.length) spans.sort((a, b) => a.position - b.position)
    return spans.flatMap((span) => segments(span.face, span.text))
  }
  if (!selected.some((face) => face && face !== candidates[0])) return segments(primary, text)
  const runs = []
  for (let i = 0; i < chars.length; ) {
    const face = selected[i] ?? candidates[0]
    const start = i++
    while (i < chars.length && (selected[i] ?? candidates[0]) === face) i++
    const value = chars.slice(start, i).join('')
    for (const part of segments(face, value)) runs.push(part)
  }
  return runs
}
