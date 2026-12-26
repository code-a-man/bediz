import type { CanvasRenderingContext2D } from '../canvas/context.js'

export type Item = Record<string, unknown>
export const radians = Math.PI / 180

function isItem(value: unknown): value is Item {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function object(value: unknown): Item {
  return isItem(value) ? value : {}
}

export function items(value: unknown): Item[] {
  return Array.isArray(value) ? value.filter(isItem) : []
}

export function num(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function unit(n: number) {
  return Math.max(0, Math.min(1, n))
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t
  return u ** 3 * a + 3 * u * t * (u * b + t * c) + t ** 3 * d
}

function component(value: unknown, i: number) {
  return num(Array.isArray(value) ? (value[i] ?? value[0]) : value)
}

// Temporal tangents describe a curve in (time, progress). Invert its x
// component before evaluating y, which may overshoot the keyframe value.
function ease(key: Item, t: number, i: number) {
  if (!key.o || !key.i || t === 0 || t === 1) return t
  const out = object(key.o)
  const into = object(key.i)
  const x1 = unit(component(out.x, i))
  const x2 = unit(component(into.x, i))
  const y1 = component(out.y, i)
  const y2 = component(into.y, i)
  if (x1 === y1 && x2 === y2) return t
  let lo = 0
  let hi = 1
  for (let step = 0; step < 18; ++step) {
    const mid = (lo + hi) / 2
    if (cubic(0, x1, x2, 1, mid) < t) lo = mid
    else hi = mid
  }
  return cubic(0, y1, y2, 1, (lo + hi) / 2)
}

export function sample(property: unknown, time: number) {
  const keys = object(property).k ?? property
  if (!Array.isArray(keys) || !isItem(keys[0]) || !('t' in keys[0]))
    return { start: keys, end: undefined, progress: 0, key: undefined }
  let index = 0
  let high = keys.length
  while (index + 1 < high) {
    const mid = (index + high) >>> 1
    if (num(object(keys[mid]).t) <= time) index = mid
    else high = mid
  }
  const key = object(keys[index])
  const prev = object(keys[index - 1])
  const next = object(keys[index + 1])
  const start = key.s ?? prev.e ?? prev.s
  const end = key.e ?? next.s
  const span = num(next.t) - num(key.t)
  const progress =
    key.h === 1 || end == null || index === keys.length - 1 || span <= 0
      ? 0
      : unit((time - num(key.t)) / span)
  return { start, end, progress, key }
}

// Spatial tangents describe a motion path. Progress is distance along it,
// not the Bezier parameter. Reuse the length table across repeated seeks.
const lengths = new WeakMap<Item, Float64Array>()

function motion(key: Item, start: unknown[], end: unknown, progress: number) {
  const x = num(start[0])
  const y = num(start[1])
  const z = num(start[2])
  const depth = start.length > 2
  const u = component(end, 0)
  const v = component(end, 1)
  const w = depth && Array.isArray(end) ? num(end[2]) : 0
  const ox = component(key.to, 0)
  const oy = component(key.to, 1)
  const oz = depth && Array.isArray(key.to) ? num(key.to[2]) : 0
  const ix = component(key.ti, 0)
  const iy = component(key.ti, 1)
  const iz = depth && Array.isArray(key.ti) ? num(key.ti[2]) : 0
  const distance = unit(ease(key, progress, 0))
  if (!(ox || oy || oz || ix || iy || iz)) {
    const point = [x + (u - x) * distance, y + (v - y) * distance]
    if (depth) point.push(z + (w - z) * distance)
    return point
  }
  const px = (t: number) => cubic(x, x + ox, u + ix, u, t)
  const py = (t: number) => cubic(y, y + oy, v + iy, v, t)
  const pz = (t: number) => cubic(z, z + oz, w + iz, w, t)
  const steps = 64
  let table = lengths.get(key)
  if (!table) {
    table = new Float64Array(steps + 1)
    let a = x
    let b = y
    let c = z
    for (let i = 1; i <= steps; i++) {
      const nextX = px(i / steps)
      const nextY = py(i / steps)
      const nextZ = depth ? pz(i / steps) : 0
      table[i] = table[i - 1] + Math.hypot(nextX - a, nextY - b, nextZ - c)
      a = nextX
      b = nextY
      c = nextZ
    }
    lengths.set(key, table)
  }
  const target = distance * table[steps]
  let i = 0
  while (i < steps - 1 && table[i + 1] < target) ++i
  const t = (i + (target - table[i]) / (table[i + 1] - table[i] || 1)) / steps
  return depth ? [px(t), py(t), pz(t)] : [px(t), py(t)]
}

export function vector(property: unknown, time: number, fallback: number[] = [0, 0]) {
  const p = object(property)
  if (p.s === true || p.s === 1) {
    const point = [scalar(p.x, time), scalar(p.y, time)]
    if (p.z != null) point.push(scalar(p.z, time))
    return point
  }
  const { start, end, progress, key } = sample(property, time)
  if (!Array.isArray(start)) return typeof start === 'number' ? [start] : fallback
  if (!key || !progress) return start.map((v) => num(v))
  if (Array.isArray(key.to) && Array.isArray(key.ti)) return motion(key, start, end, progress)
  return start.map((value, i) => {
    const a = num(value)
    const b = component(end, i)
    const t = ease(key, progress, i)
    return a + (b - a) * t
  })
}

export function scalar(property: unknown, time: number, fallback = 0): number {
  if (property === undefined) return fallback
  const { start, end, progress, key } = sample(property, time)
  const a = num(Array.isArray(start) ? start[0] : start, fallback)
  return key && progress ? a + (component(end, 0) - a) * ease(key, progress, 0) : a
}

export function pathSample(property: unknown, time: number) {
  const { start, end, key, progress } = sample(property, time)
  return {
    a: object(Array.isArray(start) ? start[0] : start),
    b: object(Array.isArray(end) ? end[0] : end),
    t: key ? ease(key, progress, 0) : 0,
  }
}

export function color([r, g, b, a = 1]: number[]) {
  return `rgba(${Math.round(unit(r) * 255)},${Math.round(unit(g) * 255)},${Math.round(unit(b) * 255)},${unit(a)})`
}

export function transform(ctx: CanvasRenderingContext2D, ks: Item, time: number) {
  const [x, y] = vector(ks.p, time)
  const [ax, ay] = vector(ks.a, time)
  const [sx, sy] = vector(ks.s, time, [100, 100])
  const angle = scalar(ks.r ?? ks.rz, time)
  const skew = scalar(ks.sk, time)
  if (x || y) ctx.translate(x, y)
  if (angle) ctx.rotate(angle * radians)
  if (skew) {
    const axis = scalar(ks.sa, time) * radians
    ctx.rotate(axis)
    ctx.transform(1, 0, -Math.tan(skew * radians), 1, 0, 0)
    ctx.rotate(-axis)
  }
  if (sx !== 100 || sy !== 100) ctx.scale(sx / 100, sy / 100)
  if (ax || ay) ctx.translate(-ax, -ay)
}
