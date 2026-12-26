import { DOMMatrix } from '../../vendor/geometry.cjs'
import { Canvas } from '../canvas/canvas.js'
import type { CanvasRenderingContext2D as Context } from '../canvas/context.js'
import { type Item, num, object, radians, scalar, vector } from './properties.js'
import type { Budget } from './shapes.js'

function unrotate(matrix: DOMMatrix, x = 0, y = 0, z = 0) {
  matrix.rotateSelf(-x, 0, 0).rotateSelf(0, -y, 0).rotateSelf(-z)
}

function model(matrix: DOMMatrix, ks: Item, time: number, inverse = false) {
  const [x, y, z = 0] = vector(ks.p, time)
  const [ax, ay, az = 0] = vector(ks.a, time)
  const [w, h, d = 100] = vector(ks.s, time, [100, 100])
  const [rx, ry, rz] = vector(ks.or, time)
  if (inverse) {
    matrix.translateSelf(ax, ay, az)
    matrix.scaleSelf(100 / w, 100 / h, 100 / d)
    unrotate(matrix, rx, ry, rz)
    unrotate(matrix, scalar(ks.rx, time), scalar(ks.ry, time), scalar(ks.rz ?? ks.r, time))
    matrix.translateSelf(-x, -y, -z)
    return
  }
  matrix.translateSelf(x, y, z)
  matrix.rotateSelf(scalar(ks.rx, time), scalar(ks.ry, time), scalar(ks.rz ?? ks.r, time))
  matrix.rotateSelf(rx, ry, rz ?? 0)
  matrix.scaleSelf(w / 100, h / 100, d / 100)
  matrix.translateSelf(-ax, -ay, -az)
}

// Rotate world coordinates into a camera looking along positive Z. A
// two-node camera uses its anchor as a point of interest in world space.
export function camera(
  layer: Item | undefined,
  parents: Item[],
  time: number,
  width: number,
  height: number,
) {
  const cx = width / 2
  const cy = height / 2
  // Default focal length in composition pixels when no camera is supplied.
  const zoom = scalar(layer?.pe, time, 879.13)
  const ks = object(layer?.ks)
  const [x, y, z = -zoom] = vector(ks.p, time, [cx, cy])
  const view = new DOMMatrix()
  const [rx, ry, rz = 0] = vector(ks.or, time)
  unrotate(view, rx, ry, rz)
  unrotate(view, scalar(ks.rx, time), scalar(ks.ry, time), scalar(ks.rz ?? ks.r, time))
  if (ks.a) {
    const [ax, ay, az = 0] = vector(ks.a, time)
    const yaw = Math.atan2(ax - x, az - z)
    const pitch = Math.atan2(ay - y, Math.hypot(ax - x, az - z))
    view.rotateSelf(pitch / radians, 0, 0).rotateSelf(0, -yaw / radians, 0)
  }
  view.translateSelf(-x, -y, -z)
  for (const parent of parents) model(view, object(parent.ks), time, true)
  return { cx, cy, zoom, view }
}

export function project(
  ctx: Context,
  cam: ReturnType<typeof camera>,
  chain: Item[],
  layer: Item,
  time: number,
  budget: Budget,
  paint: (target: Context) => void,
) {
  const { cx, cy, zoom, view } = cam
  if (!(zoom > 0)) return
  const m = DOMMatrix.fromMatrix(view)
  for (const entry of chain) model(m, object(entry.ks), time)
  model(m, object(layer.ks), time)
  if (Math.abs(m.m13) + Math.abs(m.m23) < 1e-10) {
    if (m.m43 <= 0) return
    const scale = zoom / m.m43
    ctx.transform(m.a * scale, m.b * scale, m.c * scale, m.d * scale, cx + m.e * scale, cy + m.f * scale)
    paint(ctx)
    return
  }

  // Retain analytic edge coverage when all we need is a projected quad.
  if (layer.ty === 1 && !layer.masksProperties && typeof layer.sc === 'string') {
    const w = num(layer.sw)
    const h = num(layer.sh)
    const corners = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].map(([x, y]) => m.transformPoint({ x, y }))
    if (corners.every((p) => p.z > 0)) {
      ctx.beginPath()
      for (const p of corners) ctx.lineTo(cx + (zoom * p.x) / p.z, cy + (zoom * p.y) / p.z)
      ctx.closePath()
      ctx.fillStyle = layer.sc
      ctx.fill()
      return
    }
  }

  // Inverse-project the visible rectangle into the layer plane, then sample
  // its texture at pixel centers. Scratch dimensions are bounded by the
  // destination even for a plane that crosses the camera's near plane.
  const { width, height } = ctx.canvas
  budget.spend(1 + Math.ceil((width * height) / 4096), 0)
  const inv = ctx.getTransform().inverse()
  const { a: xx, b: xy, c: yx, d: yy, e: tx, f: ty, m13: xz, m23: yz, m43: tz } = m
  const { a: ia, b: ib, c: ic, d: id, e: ie, f: iff } = inv
  let u = 0
  let v = 0
  function locate(px: number, py: number) {
    const x = (px * ia + py * ic + ie - cx) / zoom
    const y = (px * ib + py * id + iff - cy) / zoom
    const a = xx - xz * x
    const b = xy - xz * y
    const c = yx - yz * x
    const d = yy - yz * y
    const e = tz * x - tx
    const f = tz * y - ty
    const det = a * d - b * c
    u = (e * d - f * c) / det
    v = (a * f - b * e) / det
    return Number.isFinite(u) && Number.isFinite(v) && xz * u + yz * v + tz > 0
  }
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  const allVisible = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ].every(([x, y]) => {
    if (!locate(x, y)) return false
    left = Math.min(left, u)
    top = Math.min(top, v)
    right = Math.max(right, u)
    bottom = Math.max(bottom, v)
    return true
  })
  if (!allVisible) {
    const [ax, ay] = vector(object(layer.ks).a, time)
    left = ax - 2 * cx
    right = ax + 2 * cx
    top = ay - 2 * cy
    bottom = ay + 2 * cy
  }
  if (!(right > left && bottom > top)) return
  const sx = width / (right - left)
  const sy = height / (bottom - top)
  const src = new Canvas(width, height).ctx
  src.setTransform(sx, 0, 0, sy, -left * sx, -top * sy)
  paint(src)
  const input = src.getImageData(0, 0, width, height).data
  const output = src.createImageData(width, height)
  const data = output.data
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (!locate(x + 0.5, y + 0.5)) continue
      const px = (u - left) * sx - 0.5
      const py = (v - top) * sy - 0.5
      if (!(px > -1 && px < width && py > -1 && py < height)) continue
      const ix = Math.floor(px)
      const iy = Math.floor(py)
      let r = 0,
        g = 0,
        b = 0,
        alpha = 0
      for (let j = iy; j <= iy + 1; j++) {
        if (j < 0 || j >= height) continue
        for (let k = ix; k <= ix + 1; k++) {
          if (k < 0 || k >= width) continue
          const offset = (j * width + k) * 4
          const weight = input[offset + 3] * (1 - Math.abs(k - px)) * (1 - Math.abs(j - py))
          r += weight * input[offset]
          g += weight * input[offset + 1]
          b += weight * input[offset + 2]
          alpha += weight
        }
      }
      if (alpha) {
        data[i] = r / alpha
        data[i + 1] = g / alpha
        data[i + 2] = b / alpha
        data[i + 3] = alpha
      }
    }
  }
  src.putImageData(output, 0, 0)
  ctx.resetTransform()
  ctx.drawImage(src.canvas, 0, 0)
}
