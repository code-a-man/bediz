import type { CanvasRenderingContext2D as Context } from '../canvas/context.js'
import { caps, joins } from '../canvas/frame.js'
import { Path2D } from '../canvas/path.js'
import { geometry, trim } from './geometry.js'
import {
  color,
  type Item,
  items,
  num,
  object,
  radians,
  scalar,
  transform,
  unit,
  vector,
} from './properties.js'

function gradient(ctx: Context, style: Item, time: number) {
  const [x, y] = vector(style.s, time)
  const [u, v] = vector(style.e, time)
  let paint: ReturnType<Context['createRadialGradient']>
  if (style.t === 2) {
    const radius = Math.hypot(u - x, v - y)
    const angle = Math.atan2(v - y, u - x) + scalar(style.a, time) * radians
    // The highlight is a signed percentage along the rotated radius.
    const offset = radius * Math.max(-0.99, Math.min(0.99, scalar(style.h, time) / 100))
    paint = ctx.createRadialGradient(
      x + offset * Math.cos(angle),
      y + offset * Math.sin(angle),
      0,
      x,
      y,
      radius,
    )
  } else paint = ctx.createLinearGradient(x, y, u, v)
  const g = object(style.g)
  const data = vector(g.k, time)
  const n = Math.min(Math.floor(num(g.p)), Math.floor(data.length / 4)) * 4
  if (n <= 0 || !data.every(Number.isFinite)) return paint
  // Merge the two sorted stop lists so an opacity change between two
  // colors survives, including fades whose endpoints are both opaque.
  let c = 0
  let a = n
  const alphaEnd = data.length - ((data.length - n) % 2)
  while (c < n || a < alphaEnd) {
    const at = Math.min(c < n ? data[c] : Infinity, a < alphaEnd ? data[a] : Infinity)
    const channel = (cursor: number, step: number, offset: number, first: number, end: number) => {
      if (cursor === first) return data[first + offset]
      const prev = data[cursor - step + offset]
      if (cursor >= end) return prev
      if (at === data[cursor]) return data[cursor + offset]
      const t = (at - data[cursor - step]) / (data[cursor] - data[cursor - step])
      return prev + (data[cursor + offset] - prev) * t
    }
    const rgba = [1, 2, 3].map((i) => channel(c, 4, i, 0, n))
    if (n < alphaEnd) rgba.push(channel(a, 2, 1, n, alphaEnd))
    paint.addColorStop(unit(at), color(rgba))
    if (c < n && data[c] === at) c += 4
    if (a < alphaEnd && data[a] === at) a += 2
  }
  return paint
}

function paint(ctx: Context, style: Item, path: Path2D, time: number) {
  const fill = style.ty === 'fl' || style.ty === 'gf'
  const width = scalar(style.w, time)
  if (!fill && width <= 0) return
  const brush = style.g ? gradient(ctx, style, time) : color(vector(style.c, time))
  ctx.save()
  ctx.globalAlpha *= unit(scalar(style.o, time, 100) / 100)
  if (fill) {
    ctx.fillStyle = brush
    ctx.fill(path, style.r === 2 ? 'evenodd' : 'nonzero')
  } else {
    ctx.strokeStyle = brush
    ctx.lineWidth = width
    ctx.lineCap = caps[num(style.lc, 1) - 1] ?? 'butt'
    ctx.lineJoin = joins[num(style.lj, 1) - 1] ?? 'miter'
    ctx.miterLimit = num(style.ml, 4)
    const dash = []
    for (const entry of items(style.d)) {
      const value = scalar(entry.v, time)
      if (entry.n === 'o') ctx.lineDashOffset = value
      else dash.push(Math.max(0, value))
    }
    if (dash.length) ctx.setLineDash(dash)
    ctx.stroke(path)
  }
  ctx.restore()
}

export class Budget {
  remaining = 100000
  spend(count: number, depth: number) {
    this.remaining -= count
    if (this.remaining < 0 || depth > 64) throw new RangeError('Lottie scene is too complex')
  }
}

function repeat(ctx: Context, modifier: Item, time: number, draw: () => void) {
  const tr = object(modifier.tr)
  const count = Math.ceil(scalar(modifier.c, time))
  if (count > 10000) throw new RangeError('Too many Lottie copies')
  const offset = scalar(modifier.o, time)
  const [x, y] = vector(tr.p, time)
  const [ax, ay] = vector(tr.a, time)
  const [sx, sy] = vector(tr.s, time, [100, 100])
  const angle = scalar(tr.r, time) * radians
  const start = scalar(tr.so, time, 100)
  const end = scalar(tr.eo, time, 100)
  for (let i = 0; i < count; ++i) {
    const index = modifier.m === 2 ? i : count - 1 - i
    const step = index + offset
    ctx.save()
    ctx.translate(ax + step * x, ay + step * y)
    ctx.rotate(step * angle)
    ctx.scale((sx / 100) ** step, (sy / 100) ** step)
    ctx.translate(-ax, -ay)
    ctx.globalAlpha *= unit((start + ((end - start) * index) / Math.max(1, count - 1)) / 100)
    draw()
    ctx.restore()
  }
}

export function shapes(
  ctx: Context,
  list: Item[],
  time: number,
  budget: Budget,
  depth = 0,
  inherited: Item[] = [],
) {
  budget.spend(list.length + 1, depth)
  const tr = list.find((s) => s.ty === 'tr')
  ctx.save()
  if (tr) {
    transform(ctx, tr, time)
    ctx.globalAlpha *= unit(scalar(tr.o, time, 100) / 100)
  }
  // Styles and modifiers apply to the geometry preceding them in the stack.
  const styles = inherited.slice()
  let path: Path2D | undefined
  let modifier: Item | undefined
  function flush() {
    if (!path) return
    if (modifier) trim(path, modifier, time)
    for (const style of styles) paint(ctx, style, path, time)
    path = undefined
  }
  for (let i = list.length - 1; i >= 0; --i) {
    const shape = list[i]
    if (shape.hd) continue
    if (shape.ty === 'rp') {
      flush()
      const copies = list.slice(0, i)
      repeat(ctx, shape, time, () => shapes(ctx, copies, time, budget, depth + 1, styles))
      break
    }
    if (shape.ty === 'gr') {
      flush()
      const children = items(shape.it)
      if (modifier) children.push(modifier)
      shapes(ctx, children, time, budget, depth + 1, styles)
    } else if (shape.ty === 'tm') {
      flush()
      modifier = shape
    } else if (shape.ty === 'fl' || shape.ty === 'gf' || shape.ty === 'st' || shape.ty === 'gs') {
      flush()
      styles.push(shape)
    } else if (shape.ty === 'rc' || shape.ty === 'el' || shape.ty === 'sr' || shape.ty === 'sh') {
      path ??= new Path2D()
      geometry(path, shape, time)
    }
  }
  flush()
  ctx.restore()
}
