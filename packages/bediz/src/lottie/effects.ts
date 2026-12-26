import { Canvas } from '../canvas/canvas.js'
import type { CanvasRenderingContext2D as Context } from '../canvas/context.js'
import { directionalBlur } from './blur.js'
import { color, type Item, items, radians, scalar, unit, vector } from './properties.js'
import type { Budget } from './shapes.js'

function luma(data: Uint8ClampedArray, i: number) {
  return (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
}

export function lumaMatte(ctx: Context, opacity: number) {
  const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.round(data[i + 3] * opacity) * luma(data, i)
  ctx.putImageData(pixels, 0, 0)
}

// Tint and tritone remap luminance between two or three colors. Fill is
// the constant-color case, with opacity applied to the existing coverage.
function remap(ctx: Context, low: number[], high: number[], mix: number, mid?: number[], alpha = 1) {
  const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const y = luma(data, i)
    const a = mid && y > 0.5 ? mid : low
    const b = mid && y <= 0.5 ? mid : high
    const t = mid ? (y > 0.5 ? 2 * y - 1 : 2 * y) : y
    for (let c = 0; c < 3; c++) {
      const value = a[c] + (b[c] - a[c]) * t
      data[i + c] += (255 * value - data[i + c]) * mix
    }
    data[i + 3] *= alpha
  }
  ctx.putImageData(pixels, 0, 0)
}

// Effects apply to the isolated, already masked layer in stack order.
// The numeric codes come from Bodymovin. Older exports only have a match name.
const kinds = new Map([
  ['ADBE Tint', 20],
  ['ADBE Fill', 21],
  ['ADBE Tritone', 23],
  ['ADBE Drop Shadow', 25],
  ['ADBE Gaussian Blur 2', 29],
])

export function effects(ctx: Context, list: Item[], time: number, scale: number, budget: Budget) {
  const { width, height } = ctx.canvas
  for (const effect of list) {
    if (effect.hd || effect.en === 0 || effect.en === false) continue
    budget.spend(1 + Math.ceil((width * height) / 4096), 0)
    const type = typeof effect.mn === 'string' ? (kinds.get(effect.mn) ?? effect.ty) : effect.ty
    const values = items(effect.ef)
    const value = (i: number, fallback = 0) => scalar(values[i]?.v, time, fallback)
    const rgb = (i: number, gray = 0) => vector(values[i]?.v, time, [gray, gray, gray])
    if (type === 20) {
      remap(ctx, rgb(0), rgb(1, 1), unit(value(2, 100) / 100))
    } else if (type === 21) {
      const fill = rgb(2)
      remap(ctx, fill, fill, 1, undefined, unit(value(6, 1)))
    } else if (type === 23) {
      remap(ctx, rgb(2), rgb(0, 1), 1 - unit(value(3) / 100), rgb(1, 0.5))
    } else if (type === 25 || type === 29) {
      const output = new Canvas(width, height).ctx
      let x = 0
      let y = 0
      if (type === 25) {
        const tint = rgb(0)
        const alpha = unit(value(1, 255) / 255)
        const angle = value(2) * radians
        const distance = value(3) * scale
        const sigma = Math.max(0, value(4) * scale * 0.3)
        x = Math.sin(angle) * distance
        y = -Math.cos(angle) * distance
        if (value(5)) {
          remap(ctx, tint, tint, 1, undefined, alpha)
          output.filter = `blur(${sigma}px)`
        } else {
          const shade = color([tint[0], tint[1], tint[2], alpha])
          output.filter = `drop-shadow(${x}px ${y}px ${sigma}px ${shade})`
          x = y = 0
        }
      } else {
        const sigma = Math.max(0, value(0) * scale * 0.3)
        if (!sigma) continue
        const direction = value(1, 1)
        const repeat = !!value(2)
        if (direction === 2 || direction === 3 || repeat) {
          directionalBlur(ctx, sigma, direction, repeat)
          continue
        }
        output.filter = `blur(${sigma}px)`
      }
      output.drawImage(ctx.canvas, x, y)
      ctx = output
    }
  }
  return ctx
}
