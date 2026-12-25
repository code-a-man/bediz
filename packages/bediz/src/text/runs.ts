import { job, render } from '../native/binding.js'
import { type FontStyle, fontCandidates, type Match, resolveFont } from './fonts.js'

// The primary face owns the line metrics even when another face supplies
// every outline. Ask Blood for cmap coverage only when there is a choice.
export function fontRuns(style: FontStyle, text: string, measuring: boolean) {
  const candidates = fontCandidates(style)
  const primary = candidates[0]
  if (!primary) throw new Error('No usable OpenType font. Register a font with GlobalFonts.')
  const run = (match: Match, text: string) => ({
    match,
    text,
    data: resolveFont(style, measuring, text, match.face),
  })
  if (!text || candidates.length < 2) return [run(primary, text)]
  const chars = [...text]
  const selected: (Match | undefined)[] = new Array(chars.length)
  for (const match of candidates) {
    const coverage = render(
      job(1, 1, [{ op: 'fontCoverage', args: [], text }], [match.face.data], 'fontCoverage'),
    )
    let missing = false
    for (let i = 0; i < chars.length; i++) {
      if (!selected[i] && coverage[i]) selected[i] = match
      if (!selected[i]) missing = true
    }
    if (!missing) break
  }
  if (!selected.some((face) => face && face !== candidates[0])) return [run(primary, text)]
  const runs = []
  for (let i = 0; i < chars.length; ) {
    const face = selected[i] ?? candidates[0]
    const start = i++
    while (i < chars.length && (selected[i] ?? candidates[0]) === face) i++
    const value = chars.slice(start, i).join('')
    runs.push(run(face, value))
  }
  return runs
}
