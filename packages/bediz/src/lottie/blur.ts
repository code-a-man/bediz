import type { CanvasRenderingContext2D as Context } from '../canvas/context.js'

// Canvas blur always filters both axes against transparent black. The
// directional and repeat-edge variants need independent scanlines.
export function directionalBlur(ctx: Context, sigma: number, direction: number, repeat: boolean) {
  const { width, height } = ctx.canvas
  const window = Math.min(254, Math.round(1.8799712059732503 * sigma))
  if (window <= 1) return
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  let x0 = 0,
    x1 = width,
    y0 = 0,
    y1 = height
  if (repeat) {
    x0 = width
    y0 = height
    x1 = y1 = 0
    for (let i = 3; i < data.length; i += 4) {
      if (!data[i]) continue
      const x = (i >> 2) % width,
        y = Math.floor((i >> 2) / width)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x + 1)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y + 1)
    }
    if (x1 <= x0) return
  }

  // Match the three centered boxes used by the Blood renderer. Process
  // premultiplied channels, keeping the original alpha until the last pass.
  const widths = [window, window, window | 1]
  const pad = (2 * window + (window | 1) - 3) / 2
  const row = new Float64Array(Math.max(x1 - x0, y1 - y0) + 2 * pad)
  function line(start: number, step: number, n: number) {
    for (let channel = 0; channel < 4; channel++) {
      for (let i = 0, j = start; i < n; i++, j += step) {
        row[pad + i] = channel === 3 ? data[j + 3] : (data[j + channel] * data[j + 3]) / 255
      }
      row.fill(repeat ? row[pad] : 0, 0, pad)
      row.fill(repeat ? row[pad + n - 1] : 0, pad + n, 2 * pad + n)
      let len = n + 2 * pad
      for (const size of widths) {
        let sum = 0
        for (let i = 0; i < size; i++) sum += row[i]
        len -= size - 1
        for (let i = 0; i < len; i++) {
          const prev = row[i]
          row[i] = sum / size
          if (i + 1 < len) sum += row[i + size] - prev
        }
      }
      for (let i = 0, j = start + channel; i < n; i++, j += step) data[j] = row[i]
    }
    for (let i = 0, j = start; i < n; i++, j += step) {
      const a = data[j + 3]
      if (a && a < 255) for (let c = 0; c < 3; c++) data[j + c] *= 255 / a
    }
  }
  if (direction !== 3) for (let y = y0; y < y1; y++) line((y * width + x0) * 4, 4, x1 - x0)
  if (direction !== 2) for (let x = x0; x < x1; x++) line((y0 * width + x) * 4, 4 * width, y1 - y0)
  ctx.putImageData(pixels, 0, 0)
}
