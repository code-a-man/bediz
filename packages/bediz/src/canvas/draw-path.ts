import { type Command, job, markFill, render } from '../native/binding.js'
import type { Frame } from './frame.js'
import { type Path2D, pathCommands, pathOps, recordFill } from './path.js'

export function appendSegment(target: Frame, op: string, args: number[] = []) {
  if (!args.every(Number.isFinite)) return
  const [a, b, c, d, e, f] = target.state.matrix
  const det = a * d - b * c
  if (!det || !Number.isFinite(det)) {
    if (['rect', 'roundRect', 'arc', 'ellipse'].includes(op)) return
    if (!target.pathStarted && (op === 'quadraticCurveTo' || op === 'bezierCurveTo')) {
      target.add('moveTo', args.slice(0, 2))
      target.pathStarted = true
    }
    for (let i = 0; i + 1 < args.length; i += 2) {
      const x = args[i],
        y = args[i + 1]
      args[i] = a * x + c * y + e
      args[i + 1] = b * x + d * y + f
    }
  }
  target.add(op, args)
  if (op !== 'closePath') target.pathStarted = true
}

export function applyPath(f: Frame, path: Path2D | undefined, op: string, args: number[], text = '') {
  const [a, b, c, d] = f.state.matrix
  if (a * d === b * c) return
  let start = -1
  if (path) {
    const commands = pathCommands(path)
    if (commands === null) return
    if (!commands) throw new TypeError('Expected a Path2D')
    if (op === 'fill' || op === 'clip') recordFill(path, text)
    // Each path edit appends a fresh command. Copies share the same immutable
    // prefix, so consecutive paints can keep the path on the native stack.
    const last = commands.at(-1)
    if (f.lastPathSegment === last && f.commands.at(-1)?.op === 'popPath') {
      if (f.commands.length >= 1000000) throw new RangeError('Too many drawing commands')
      f.commands.pop()
    } else {
      if (f.commands.length + commands.length + 3 > 1000000) throw new RangeError('Too many drawing commands')
      if (op === 'fill' && args.length === 1 && commands.length >= 6) start = f.commands.length
      f.add('pushPath')
      for (const cmd of commands) f.commands.push(cmd)
      f.lastPathSegment = last
    }
  }
  f.add(op, args, text)
  if (path) f.add('popPath')
  if (op === 'clip') f.state.clipped = true
  if (start >= 0 && f.colorType === 'unorm8' && f.commands.at(-2)?.op === 'fill') {
    const s = f.state
    if (
      s.antialias !== 'none' &&
      !s.clipped &&
      !s.shadowColor &&
      s.filter === 'none' &&
      s.globalAlpha === 1 &&
      s.globalCompositeOperation === 'source-over'
    )
      markFill(f.commands, start, s.matrix)
  }
}

export function queryPath(f: Frame, path: Path2D | undefined, op: string, args: number[], text = '') {
  if (!args.every(Number.isFinite)) return false
  const commands: Command[] = path
    ? [{ op: 'matrix', args: f.state.matrix, text: '' }, ...(pathCommands(path) ?? [])]
    : f.commands.filter((cmd) => pathOps.has(cmd.op))
  commands.push({ op, args, text })
  return render(job(1, 1, commands, [], 'raw'))[0] === 1
}
