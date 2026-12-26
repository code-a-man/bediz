import type { Path2D } from '../canvas/path.js'
import { type Item, num, pathSample, radians, scalar, vector } from './properties.js'

function point(start: unknown, end: unknown, i: number, t: number) {
  const p = Array.isArray(start) && Array.isArray(start[i]) ? start[i] : []
  const q = Array.isArray(end) && Array.isArray(end[i]) ? end[i] : p
  return [num(p[0]) + t * (num(q[0]) - num(p[0])), num(p[1]) + t * (num(q[1]) - num(p[1]))]
}

export function contour(path: Path2D, property: unknown, time: number) {
  const { a, b, t } = pathSample(property, time)
  if (!Array.isArray(a.v) || !a.v.length) return
  const n = a.v.length
  let [x, y] = point(a.v, b.v, 0, t)
  path.moveTo(x, y)
  for (let i = 1; i < n || (a.c && i === n); ++i) {
    const j = i % n
    const [u, v] = point(a.v, b.v, j, t)
    const [ox, oy] = point(a.o, b.o, i - 1, t)
    const [ix, iy] = point(a.i, b.i, j, t)
    if (ox || oy || ix || iy) path.bezierCurveTo(x + ox, y + oy, u + ix, v + iy, u, v)
    else path.lineTo(u, v)
    x = u
    y = v
  }
  if (a.c) path.closePath()
}

export function geometry(path: Path2D, shape: Item, time: number) {
  if (shape.ty === 'sh') return contour(path, shape.ks, time)
  const [x, y] = vector(shape.p, time)
  const [w, h] = vector(shape.s, time)
  const reverse = shape.d === 3
  if (shape.ty === 'rc') {
    const radius = Math.max(0, scalar(shape.r, time))
    path.roundRect(x - w / 2, y - h / 2, w, h, radius)
  } else if (shape.ty === 'el') {
    path.moveTo(x, y - h / 2)
    path.ellipse(
      x,
      y,
      Math.abs(w / 2),
      Math.abs(h / 2),
      0,
      -Math.PI / 2,
      (reverse ? -2.5 : 1.5) * Math.PI,
      reverse,
    )
    path.closePath()
  } else if (shape.ty === 'sr') {
    const star = shape.sy !== 2
    const count = Math.floor(scalar(shape.pt, time)) * (star ? 2 : 1)
    if (count < 2 || count > 10000) return
    const rotation = (scalar(shape.r, time) - 90) * radians
    const outer = scalar(shape.or, time)
    const inner = scalar(shape.ir, time)
    for (let i = 0; i < count; ++i) {
      const angle = rotation + ((reverse ? -2 : 2) * Math.PI * i) / count
      const radius = star && i % 2 ? inner : outer
      const px = x + Math.cos(angle) * radius
      const py = y + Math.sin(angle) * radius
      if (i) path.lineTo(px, py)
      else path.moveTo(px, py)
    }
    path.closePath()
  }
}

export function trim(path: Path2D, modifier: Item, time: number) {
  const s = scalar(modifier.s, time) / 100
  const e = scalar(modifier.e, time, 100) / 100
  const length = Math.abs(e - s)
  if (length >= 1) return
  const offset = Math.min(s, e) + scalar(modifier.o, time) / 360
  const start = offset - Math.floor(offset)
  const end = start + length
  if (end > 1) path.trim(end - 1, start, true)
  else path.trim(start, end)
}
