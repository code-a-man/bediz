import { type Item, num, object, scalar, unit, vector } from './properties.js'
import type { Budget } from './shapes.js'

let graphemes: Intl.Segmenter | undefined

// Range selectors count graphemes, non-space graphemes, words or lines.
// Fractional square ranges partially select the characters on either edge.
function selector(s: Item, count: number, time: number) {
  const scale = s.r === 2 ? 1 : count / 100
  const offset = scalar(s.o, time) * scale
  const a = scalar(s.s, time) * scale + offset
  const b = scalar(s.e, time, s.r === 2 ? count : 100) * scale + offset
  const start = Math.min(a, b)
  const end = Math.max(a, b)
  const smooth = unit(scalar(s.sm, time, 100) / 100)
  return (index: number) => {
    if (index < 0) return 0
    const t = unit((index + 0.5 - start) / (end - start || 1e-9))
    switch (s.sh) {
      case 2:
        return t
      case 3:
        return 1 - t
      case 4:
        return 1 - Math.abs(2 * t - 1)
      case 5:
        return Math.sqrt(4 * t * (1 - t))
      case 6:
        return 0.5 - 0.5 * Math.cos(2 * Math.PI * t)
      default: {
        const portion = unit(Math.min(index + 1, end) - Math.max(index, start))
        return smooth ? unit((portion - 0.5) / smooth + 0.5) : Number(portion >= 0.5)
      }
    }
  }
}

export function letters(lines: string[], animators: Item[], doc: Item, time: number, budget: Budget) {
  graphemes ??= new Intl.Segmenter('und', { granularity: 'grapheme' })
  const segmenter = graphemes
  const fill = vector(doc.fc, time, [0, 0, 0])
  const stroke = vector(doc.sc, time, [0, 0, 0])
  let chars = 0,
    visible = 0,
    words = 0
  const runs = lines.map((line, row) => {
    let space = true
    return Array.from(segmenter.segment(line), ({ segment: ch }) => {
      budget.spend(1 + animators.length, 0)
      const blank = /^\s+$/u.test(ch)
      if (space && !blank) words++
      space = blank
      return {
        ch,
        indices: [chars++, blank ? -1 : visible++, blank ? -1 : words - 1, row],
        x: 0,
        y: 0,
        ax: 0,
        ay: 0,
        sx: 1,
        sy: 1,
        rotation: 0,
        alpha: 1,
        tracking: 0,
        fill,
        stroke,
        width: num(doc.sw),
      }
    })
  })
  const counts = [chars, visible, words, lines.length]
  for (const entry of animators) {
    const s = object(entry.s)
    const a = object(entry.a)
    const group = num(s.b, 1) - 1
    if (!counts[group]) continue
    const select = selector(s, counts[group], time)
    const amount = scalar(s.a, time, 100) / 100
    const [x, y] = vector(a.p, time)
    const [ax, ay] = vector(a.a, time)
    const [sx, sy] = vector(a.s, time, [100, 100])
    const rotation = scalar(a.r ?? a.rz, time)
    const opacity = scalar(a.o, time, 100) / 100
    const tracking = scalar(a.t, time)
    const fc = vector(a.fc, time, fill)
    const sc = vector(a.sc, time, stroke)
    const sw = scalar(a.sw, time)
    for (const line of runs) {
      for (const glyph of line) {
        const t = amount * select(glyph.indices[group])
        if (!t) continue
        glyph.x += x * t
        glyph.y += y * t
        glyph.ax += ax * t
        glyph.ay += ay * t
        glyph.rotation += rotation * t
        glyph.sx *= 1 + (sx / 100 - 1) * t
        glyph.sy *= 1 + (sy / 100 - 1) * t
        glyph.alpha *= unit(1 + (opacity - 1) * t)
        glyph.tracking += tracking * t
        if (a.fc) glyph.fill = glyph.fill.map((v, i) => v + ((fc[i] ?? v) - v) * t)
        if (a.sc) glyph.stroke = glyph.stroke.map((v, i) => v + ((sc[i] ?? v) - v) * t)
        if (a.sw) glyph.width += (sw - glyph.width) * t
      }
    }
  }
  return runs
}
