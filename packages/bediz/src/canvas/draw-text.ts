import { markFill } from '../native/binding.js'
import { canvasRuns } from '../text/emoji.js'
import { fontCandidates, type Match, resolveFont } from '../text/fonts.js'
import { alignment, baselines, measure, measureRuns, type TextMetrics } from '../text/measure.js'
import { directRun, type fontRuns } from '../text/runs.js'
import type { CanvasRenderingContext2D } from './context.js'
import { type Frame, frame, identity } from './frame.js'
import { domString, invalid, numeric, requireArgs } from './webidl.js'

function bounds(runs: ReturnType<typeof canvasRuns>, letter: number, word: number, rtl: boolean) {
  return runs.map((r) => {
    if ('emoji' in r)
      return {
        width: r.advance + letter,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: Math.ceil(r.advance),
        actualBoundingBoxAscent: Math.ceil(r.ascent),
        actualBoundingBoxDescent: Math.ceil(r.height - r.ascent),
      }
    return measure(r.data, r.match.size, r.text, 0, 0, letter + r.match.tracking, word, rtl, r.match)
  })
}

export function measureText(context: CanvasRenderingContext2D, count: number, text: string): TextMetrics {
  const prefix = "Failed to execute 'measureText' on 'CanvasRenderingContext2D': "
  if (count === 0) invalid(prefix, '1 argument required, but only 0 present.')
  const value = domString(text, prefix)
  const { font, letterSpacing, wordSpacing } = frame(context.canvas).state
  const runs = canvasRuns(
    font,
    value,
    true,
    context.direction === 'rtl',
    !letterSpacing.px && !wordSpacing.px,
  )
  const primary = fontCandidates(font)[0]
  const rtl = context.direction === 'rtl'
  const align = alignment(context.textAlign, context.direction)
  const base = baselines.indexOf(context.textBaseline)
  const first = runs[0]
  if (runs.length === 1 && 'match' in first && first.match === primary) {
    return measure(
      first.data,
      primary.size,
      first.text,
      align,
      base,
      letterSpacing.px + primary.tracking,
      wordSpacing.px,
      rtl,
      primary,
    )
  }
  const line = measure(resolveFont(font, true), primary.size, '', 0, base, 0, 0, rtl, primary)
  const parts = bounds(runs, letterSpacing.px, wordSpacing.px, rtl)
  return measureRuns(line, parts, align)
}

export function drawText(
  context: CanvasRenderingContext2D,
  op: 'fillText' | 'strokeText',
  count: number,
  text: string,
  x: number,
  y: number,
  maxWidth?: number,
) {
  const prefix = `Failed to execute '${op}' on 'CanvasRenderingContext2D': `
  requireArgs(prefix, count, 3)
  const value = typeof text === 'string' ? text : domString(text, prefix)
  if (typeof x !== 'number') x = numeric(x, prefix)
  if (typeof y !== 'number') y = numeric(y, prefix)
  if (maxWidth !== undefined) {
    maxWidth = numeric(maxWidth, prefix)
    if (!Number.isFinite(maxWidth) || maxWidth <= 0) return
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  const f = frame(context.canvas)
  const { font, letterSpacing, wordSpacing, textAlign, textBaseline, direction } = f.state
  const candidates = fontCandidates(font)
  const primary = candidates[0]
  const align = alignment(textAlign, direction)
  const base = baselines.indexOf(textBaseline)
  const direct = directRun(font, value, candidates)
  if (direct) return record(f, op, direct, x, y, maxWidth, align, base)
  const runs = canvasRuns(font, value, false, direction === 'rtl', !letterSpacing.px && !wordSpacing.px)
  if (runs.length === 1 && 'match' in runs[0] && runs[0].match === primary)
    return record(f, op, runs[0], x, y, maxWidth, align, base)
  return drawRuns(f, op, runs, x, y, maxWidth, align, base, primary)
}

function drawRuns(
  f: Frame,
  op: 'fillText' | 'strokeText',
  runs: ReturnType<typeof canvasRuns>,
  x: number,
  y: number,
  maxWidth: number | undefined,
  align: number,
  base: number,
  primary: Match,
) {
  const { font, letterSpacing, wordSpacing, direction } = f.state
  const rtl = direction === 'rtl'
  const parts = bounds(runs, letterSpacing.px, wordSpacing.px, rtl)
  const width = parts.reduce((total, part) => total + part.width, 0)
  const scale = maxWidth && width > maxWidth ? maxWidth / width : 1
  x -= (width * scale * align) / 2
  // Alphabetic is already the origin for the individual runs.
  if (base !== 0)
    y -= measure(resolveFont(font, true), primary.size, '', 0, base, 0, 0, rtl, primary).alphabeticBaseline
  for (const [i, run] of runs.entries()) {
    const advance = parts[i].width * scale
    if ('emoji' in run) {
      const { data, width, height } = run.emoji
      const { state } = f
      const fill = op === 'fillText'
      const style = fill ? state.fillStyle : state.strokeStyle
      const alpha = typeof style === 'string' ? (fill ? state.rgba : state.strokeRgba) & 255 : 255
      const resource = f.resource(data)
      if (alpha < 255) f.add('alpha', [(state.globalAlpha * alpha) / 255])
      f.add('drawImage', [
        resource,
        width,
        height,
        0,
        0,
        width,
        height,
        x,
        y - run.ascent,
        run.advance * scale,
        run.height,
      ])
      if (alpha < 255) f.add('alpha', [state.globalAlpha])
    } else record(f, op, run, x, y, advance, 0, 0)
    x += advance
  }
}

function record(
  f: Frame,
  op: 'fillText' | 'strokeText',
  run: ReturnType<typeof fontRuns>[number],
  x: number,
  y: number,
  maxWidth: number | undefined,
  align: number,
  base: number,
) {
  const s = f.state
  const {
    data,
    text: value,
    match: { size, flags, tracking, axes, face, features },
  } = run
  if (!size) return
  if (f.font !== data || f.fontAxes !== axes || f.svg !== undefined) {
    if (axes && !f.vector)
      f.add('systemFont', [
        f.resource(data),
        f.resource(face.data),
        ...(axes.length ? [f.resource(axes)] : []),
      ])
    else f.add('font', [f.resource(data)], f.svg ? s.font.names.join(', ') : '')
    f.font = data
    f.fontAxes = axes
  }
  const args = [
    x,
    y,
    size,
    maxWidth ?? 0,
    align,
    base,
    s.letterSpacing.px + tracking,
    s.wordSpacing.px,
    Number(s.direction === 'rtl') | flags | (features ? (f.resource(features) + 1) << 7 : 0),
  ]
  if (op === 'fillText') {
    if (typeof s.fillStyle === 'string') {
      args.push(s.rgba)
      f.add(op, args, value)
    } else f.add(op, [...args, ...f.fill()], value)
    return
  }
  const start = f.commands.length
  f.add(op, f.stroke(args), value)
  const cmd = f.commands[start]
  // The native renderer caches individual masks for these strokes.
  // Avoid allocating a separate full-line cache key and output slot.
  if (
    s.lineJoin === 'round' &&
    s.matrix === identity &&
    s.lineWidth <= 64 &&
    size <= 192 &&
    !maxWidth &&
    !(flags & (2 | 4 | 32)) && // No synthetic italic, bold or grid fitting.
    !s.dash.length
  )
    return
  if (
    cmd?.op === op &&
    cmd.args.length === 16 &&
    (cmd.args[15] & 255) === 255 &&
    !axes &&
    !features &&
    value.length <= 256 &&
    f.alpha &&
    f.colorType === 'unorm8' &&
    f.space === 'srgb' &&
    s.antialias !== 'none' &&
    !s.clipped &&
    !s.shadowColor &&
    s.filter === 'none' &&
    s.globalAlpha === 1 &&
    s.globalCompositeOperation === 'source-over'
  )
    markFill(f.commands, start, s.matrix, data)
}
