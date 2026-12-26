// biome-ignore-all lint/complexity/noArguments: WebIDL distinguishes omitted arguments from undefined
import type { DOMMatrix2DInit, DOMMatrixInit } from '../../vendor/geometry.cjs'
import { type Command, job, render, svgBounds } from '../native/binding.js'
import { domString, invalid, matrixDictionary, numeric, requireArgs } from './webidl.js'

type Radius = number | { x?: number; y?: number; z?: number; w?: number }
export type Rule = 'nonzero' | 'evenodd'
export const pathOps = new Set([
  'beginPath',
  'svgPath',
  'closePath',
  'moveTo',
  'lineTo',
  'rect',
  'roundRect',
  'arc',
  'arcTo',
  'ellipse',
  'bezierCurveTo',
  'quadraticCurveTo',
  'matrix',
  'save',
  'restore',
  'pushPath',
  'popPath',
  'appendPath',
  'combinePaths',
  'simplifyPath',
  'asWinding',
  'transformPath',
  'dashPath',
  'trimPath',
  'roundPath',
  'strokePath',
])
function pathPrefix(receiver: PathCommands, method: string) {
  return `Failed to execute '${method}' on '${receiver instanceof Path2D ? 'Path2D' : 'CanvasRenderingContext2D'}': `
}

function negativeRadius(receiver: PathCommands, method: string, radius: number, axis = ''): never {
  throw new DOMException(
    `${pathPrefix(receiver, method)}The ${axis}radius provided (${radius}) is negative.`,
    'IndexSizeError',
  )
}

export abstract class PathCommands {
  protected abstract segment(op: string, args?: number[]): void
  closePath() {
    this.segment('closePath')
  }
  moveTo(x: number, y: number) {
    if (arguments.length < 2) requireArgs(pathPrefix(this, 'moveTo'), arguments.length, 2)
    this.segment('moveTo', [x, y])
  }
  lineTo(x: number, y: number) {
    if (arguments.length < 2) requireArgs(pathPrefix(this, 'lineTo'), arguments.length, 2)
    this.segment('lineTo', [x, y])
  }
  rect(x: number, y: number, w: number, h: number) {
    if (arguments.length < 4) requireArgs(pathPrefix(this, 'rect'), arguments.length, 4)
    this.segment('rect', [x, y, w, h])
  }
  roundRect(x: number, y: number, w: number, h: number, radii: Radius | Iterable<Radius> = 0) {
    const prefix = pathPrefix(this, 'roundRect')
    requireArgs(prefix, arguments.length, 4)
    const corners = radii != null && typeof radii === 'object' && Symbol.iterator in radii ? radii : [radii]
    const args = [x, y, w, h]
    for (const r of corners) {
      const point = r != null && typeof r === 'object'
      const rx = numeric(point ? (r.x ?? 0) : r, prefix)
      const ry = point ? numeric(r.y ?? 0, prefix) : rx
      if (rx < 0 || ry < 0) {
        const axis = point ? (rx < 0 ? 'X-radius' : 'Y-radius') : 'Radius'
        throw new RangeError(`${prefix}${axis} value ${rx < 0 ? rx : ry} is negative.`)
      }
      args.push(rx, ry)
      if (args.length > 12) break
    }
    if (args.length === 4 || args.length > 12)
      throw new RangeError(
        `${prefix}${(args.length - 4) / 2} radii provided. Between one and four radii are necessary.`,
      )
    this.segment('roundRect', args)
  }
  arc(x: number, y: number, r: number, start: number, end: number, ccw = false) {
    if (arguments.length < 5) requireArgs(pathPrefix(this, 'arc'), arguments.length, 5)
    if (r < 0) negativeRadius(this, 'arc', r)
    this.segment('arc', [x, y, r, start, end, Number(ccw)])
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    if (arguments.length < 5) requireArgs(pathPrefix(this, 'arcTo'), arguments.length, 5)
    if (r < 0) negativeRadius(this, 'arcTo', r)
    this.segment('arcTo', [x1, y1, x2, y2, r])
  }
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
    ccw = false,
  ) {
    if (arguments.length < 7) requireArgs(pathPrefix(this, 'ellipse'), arguments.length, 7)
    if (rx < 0) negativeRadius(this, 'ellipse', rx, 'major-axis ')
    if (ry < 0) negativeRadius(this, 'ellipse', ry, 'minor-axis ')
    this.segment('ellipse', [x, y, rx, ry, rotation, start, end, Number(ccw)])
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    if (arguments.length < 4) requireArgs(pathPrefix(this, 'quadraticCurveTo'), arguments.length, 4)
    this.segment('quadraticCurveTo', [cx, cy, x, y])
  }
  bezierCurveTo(cx: number, cy: number, u: number, v: number, x: number, y: number) {
    if (arguments.length < 6) requireArgs(pathPrefix(this, 'bezierCurveTo'), arguments.length, 6)
    this.segment('bezierCurveTo', [cx, cy, u, v, x, y])
  }
}

export const FillType = { Winding: 0, EvenOdd: 1, InverseWinding: 2, InverseEvenOdd: 3 } as const
export type FillType = (typeof FillType)[keyof typeof FillType]
export const PathOp = { Difference: 0, Intersect: 1, Union: 2, Xor: 3, ReverseDifference: 4 } as const
export type PathOp = (typeof PathOp)[keyof typeof PathOp]
export const StrokeCap = { Butt: 0, Round: 1, Square: 2 } as const
export const StrokeJoin = { Miter: 0, Round: 1, Bevel: 2 } as const
export type StrokeCap = (typeof StrokeCap)[keyof typeof StrokeCap]
export type StrokeJoin = (typeof StrokeJoin)[keyof typeof StrokeJoin]
export interface StrokeOptions {
  width?: number
  miterLimit?: number
  cap?: StrokeCap
  join?: StrokeJoin
}
type Bounds = [left: number, top: number, right: number, bottom: number]

function pathNumber(value: number, type: 'i32' | 'f64', field = '', nameOfEnum = 'FillType') {
  if (typeof value === 'number') return value
  const name = value === null ? 'Null' : typeof value
  const prefix =
    type === 'i32' ? `Failed to convert napi value into enum \`${nameOfEnum}\`. NumberExpected, ` : ''
  const kind = name[0].toUpperCase() + name.slice(1)
  throw Object.assign(
    new Error(`${prefix}Failed to convert napi value ${kind} into rust type \`${type}\`${field}`),
    { code: 'NumberExpected' },
  )
}

export function pathEnum(value: number, name: string, max: number, field = '') {
  const n = pathNumber(value, 'i32', field, name) | 0
  if (n < 0 || n > max)
    throw Object.assign(new Error(`value \`${n}\` does not match any variant of enum \`${name}\`${field}`), {
      code: 'InvalidArg',
    })
  return n
}

function fillType(value: number): FillType {
  return pathEnum(value, 'FillType', 3) as FillType
}

// Expose the internal commands to the context without exposing mutable arrays
// on the public Path2D prototype. Null denotes an overflowing transform.
export let pathCommands: (path: Path2D) => Command[] | null | undefined
export let recordFill: (path: Path2D, rule: string) => void
export class Path2D extends PathCommands {
  #commands: Command[] | null
  #fill: FillType = FillType.Winding
  #boxes?: Buffer
  static {
    pathCommands = (p) => (typeof p === 'object' && p !== null && #commands in p ? p.#commands : undefined)
    recordFill = (p, rule) => {
      p.#fill = rule === 'evenodd' ? FillType.EvenOdd : FillType.Winding
    }
  }
  constructor(other?: Path2D | string) {
    super()
    if (typeof other === 'object' && other !== null && #commands in other) {
      this.#commands = other.#commands?.slice() ?? null
      this.#fill = other.#fill
      return
    }
    const text = other === undefined ? '' : domString(other, "Failed to construct 'Path2D': ")
    this.#commands = text ? [{ op: 'svgPath', args: [], text }] : []
  }
  setFillType(type: FillType) {
    this.#fill = fillType(type)
  }
  getFillType(): FillType {
    return this.#fill
  }
  getFillTypeString(): Rule {
    return this.getFillType() === FillType.EvenOdd ? 'evenodd' : 'nonzero'
  }
  isPointInPath(x: number, y: number, type: FillType = FillType.Winding): boolean {
    const args = [pathNumber(x, 'f64'), pathNumber(y, 'f64')].map(Math.fround)
    const rule = fillType(type ?? FillType.Winding)
    if (!args.every(Number.isFinite)) return false
    const query = { op: 'inPath', args, text: rule & 1 ? 'evenodd' : 'nonzero' }
    const data = render(job(1, 1, [...(this.#commands ?? []), query], [], 'raw'))
    return rule >= FillType.InverseWinding ? data[0] === 0 : data[0] === 1
  }
  transform(matrix: DOMMatrix2DInit): this {
    if (matrix == null) throw new TypeError('Cannot convert undefined or null to object')
    const args = []
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
      const value = matrix[key]
      if (value === undefined)
        throw Object.assign(new Error(`Missing field \`${key}\``), { code: 'InvalidArg' })
      args.push(Math.fround(pathNumber(value, 'f64', ` on Matrix.${key}`)))
    }
    if (args.every(Number.isFinite)) this.segment('transformPath', args)
    else {
      this.#commands = null
      this.#boxes = undefined
    }
    return this
  }
  op(other: Path2D, operation: PathOp): this {
    const source = pathCommands(other)
    if (source === undefined)
      throw Object.assign(new Error('Failed to recover `Path` type from napi value'), { code: 'InvalidArg' })
    const op = pathEnum(operation, 'PathOp', 4)
    // Each bit represents one pair of inside flags (00, 01, 10, 11).
    // Normalize inverse fills before sending the finite boundary to Blood.
    const a = this.#fill & 2 ? 3 : 12
    const b = other.#fill & 2 ? 5 : 10
    const bits = [a & ~b, a & b, a | b, a ^ b, b & ~a][op]
    const inverse = bits & 1
    const mode = [4, 8, 14, 6, 2].indexOf(inverse ? bits ^ 15 : bits)
    const commands = this.#commands
    if (commands) {
      const n = source?.length ?? 0
      if (commands.length + n + 2 > 1000000) throw new RangeError('Too many path commands')
      this.segment('pushPath')
      if (source) for (let i = 0; i < n; i++) commands.push(source[i])
      this.segment('combinePaths', [mode, this.#fill & 1, other.#fill & 1])
    }
    this.#fill = inverse ? FillType.InverseEvenOdd : FillType.EvenOdd
    return this
  }
  simplify(): this {
    this.segment('simplifyPath', [this.#fill & 1])
    this.#fill = this.#fill & 2 ? FillType.InverseEvenOdd : FillType.EvenOdd
    return this
  }
  asWinding(): this {
    if (this.#fill & 1) this.segment('asWinding')
    this.#fill = this.#fill & 2 ? FillType.InverseWinding : FillType.Winding
    return this
  }
  dash(on: number, off: number, phase: number): this {
    const size = Math.fround(pathNumber(on, 'f64'))
    const gap = Math.fround(pathNumber(off, 'f64'))
    const offset = Math.fround(pathNumber(phase, 'f64'))
    if (size >= 0 && gap >= 0 && size + gap > 0 && Number.isFinite(size + gap + offset)) {
      this.segment('dashPath', [size, gap, offset])
      this.#fill = FillType.Winding
    }
    return this
  }
  trim(start: number, end: number, isComplement = false): this {
    const a = Math.fround(pathNumber(start, 'f64'))
    const b = Math.fround(pathNumber(end, 'f64'))
    if (isComplement != null && typeof isComplement !== 'boolean')
      throw Object.assign(new Error('Failed to convert napi value into rust type `bool`'), {
        code: 'BooleanExpected',
      })
    if (!Number.isFinite(a) || !Number.isFinite(b)) return this
    const lo = Math.min(1, Math.max(0, a))
    const hi = Math.min(1, Math.max(0, b))
    if (isComplement ? lo >= hi : lo === 0 && hi === 1) return this
    this.segment('trimPath', [lo, hi, isComplement ? 1 : 0])
    this.#fill = FillType.Winding
    return this
  }
  round(radius: number): this {
    const r = Math.fround(pathNumber(radius, 'f64'))
    if (r > 0 && Number.isFinite(r)) {
      this.segment('roundPath', [r])
      this.#fill = FillType.Winding
    }
    return this
  }
  stroke(options?: StrokeOptions): this {
    if (options == null) throw new TypeError('Cannot convert undefined or null to object')
    const { width = 1, miterLimit = 4, cap = StrokeCap.Butt, join = StrokeJoin.Miter } = options
    const size = Math.fround(pathNumber(width, 'f64', ' on StrokeOptions.width'))
    const limit = Math.fround(pathNumber(miterLimit, 'f64', ' on StrokeOptions.miterLimit'))
    const end = pathEnum(cap, 'StrokeCap', 2, ' on StrokeOptions.cap')
    const corner = pathEnum(join, 'StrokeJoin', 2, ' on StrokeOptions.join')
    if (size > 0 && Number.isFinite(size) && Number.isFinite(limit)) {
      this.segment('strokePath', [size, end, corner, limit, 0, 0])
      this.#fill = FillType.Winding
    }
    return this
  }
  equals(other: Path2D): boolean {
    const a = this.#commands
    const b = pathCommands(other)
    if (b === undefined)
      throw Object.assign(new Error('Failed to recover `Path` type from napi value'), { code: 'InvalidArg' })
    if (this.#fill !== other.#fill) return false
    if (a === b) return true
    const commands = [
      ...(a ?? []),
      { op: 'pushPath', args: [], text: '' },
      ...(b ?? []),
      { op: 'equalPaths', args: [], text: '' },
    ]
    return render(job(1, 1, commands, [], 'raw'))[0] === 1
  }
  #bounds(offset: number): Bounds {
    const commands = this.#commands
    if (!commands?.length) return [0, 0, 0, 0]
    if (!this.#boxes) {
      // A single SVG string can go straight to the parser without a JSON draw job.
      if (commands.length === 1 && commands[0].op === 'svgPath') {
        this.#boxes = svgBounds(commands[0].text)
      } else {
        const query = { op: 'pathBounds', args: [], text: '' }
        this.#boxes = render(job(1, 1, [...commands, query], [], 'raw'))
      }
    }
    const b = this.#boxes
    return [
      b.readFloatBE(offset),
      b.readFloatBE(offset + 4),
      b.readFloatBE(offset + 8),
      b.readFloatBE(offset + 12),
    ]
  }
  getBounds(): Bounds {
    return this.#bounds(0)
  }
  computeTightBounds(): Bounds {
    return this.#bounds(16)
  }
  toSVGString() {
    const commands = pathCommands(this)
    if (commands === undefined) throw new TypeError('Illegal invocation')
    if (!commands?.length) return ''
    const query = { op: 'toSVGString', args: [], text: '' }
    return render(job(1, 1, [...commands, query], [], 'raw')).toString()
  }
  addPath(other: Path2D, transform: DOMMatrixInit = {}) {
    const prefix = "Failed to execute 'addPath' on 'Path2D': "
    if (pathCommands(this) === undefined) throw new TypeError('Illegal invocation')
    if (arguments.length === 0) invalid(prefix, '1 argument required, but only 0 present.')
    if (pathCommands(other) === undefined) invalid(prefix, "parameter 1 is not of type 'Path2D'.")
    const matrix = matrixDictionary(transform, prefix, true)
    const commands = pathCommands(this)
    const source = pathCommands(other)
    if (!commands || !matrix.every(Number.isFinite) || source?.length === 0) return
    if (!source || matrix.some((x) => !Number.isFinite(Math.fround(x)))) {
      this.#commands = null
      this.#boxes = undefined
      return
    }
    const length = source.length
    if (commands.length + length + 2 > 1000000) throw new RangeError('Too many path commands')
    this.segment('pushPath')
    for (let i = 0; i < length; i++) commands.push(source[i])
    this.segment('appendPath', matrix)
  }
  protected segment(op: string, args: number[] = []) {
    if (!args.every(Number.isFinite)) return
    const commands = pathCommands(this)
    if (commands === undefined) throw new TypeError('Illegal invocation')
    if (commands === null) return
    if (commands.length >= 1000000) throw new RangeError('Too many path commands')
    this.#boxes = undefined
    commands.push({ op, args, text: '' })
  }
}
