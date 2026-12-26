import { job, render } from '../native/binding.js'
import { complexScript, type FontStyle, fontCandidates, type Match, resolveFont } from './fonts.js'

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

function coverage(match: Match, text: string) {
  return render(job(1, 1, [{ op: 'fontCoverage', args: [], text }], [match.face.data], 'fontCoverage'))
}

// Compose accents before fallback can send the mark to a different face.
// Keep the original sequence when no candidate provides a composed glyph.
function composeAccents(text: string, candidates: Match[]) {
  if (!/[\u0300-\u036f]/.test(text)) return text
  const accents = /\p{Letter}[\u0300-\u036f]+/gu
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

// The primary face owns the line metrics even when another face supplies
// every outline. Ask Blood for cmap coverage only when there is a choice.
export function fontRuns(style: FontStyle, text: string, measuring: boolean, rtl = false) {
  const candidates = fontCandidates(style)
  const primary = candidates[0]
  if (!primary) throw new Error('No usable OpenType font. Register a font with GlobalFonts.')
  text = composeAccents(text, candidates)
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
  const complex = complexScript.test(text)
  if (!text || (!complex && candidates.length < 2)) return segments(primary, text)
  const chars = [...text]
  const selected: (Match | undefined)[] = new Array(chars.length)
  function choose(match: Match) {
    const mask = coverage(match, text)
    let missing = false
    for (let i = 0; i < chars.length; i++) {
      if (!selected[i] && mask[i]) selected[i] = match
      if (!selected[i]) missing = true
    }
    return !missing
  }
  if (!candidates.some(choose) && complex) scriptFonts(style, text).some(choose)
  if (complex) {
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
