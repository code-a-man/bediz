import { labRgb, lchRgb, profileRgb } from './color-spaces.js'

// Inverses of the canvas profile transforms, composed for linear sRGB input.
function lab([r, g, b]: number[], ok: boolean) {
  if (ok) {
    const l = Math.cbrt(0.412255094 * r + 0.536361429 * g + 0.051432037 * b)
    const m = Math.cbrt(0.211912257 * r + 0.680675984 * g + 0.107374984 * b)
    const s = Math.cbrt(0.088297894 * r + 0.281701458 * g + 0.629892205 * b)
    return [
      0.210454256 * l + 0.793617791 * m - 0.004072047 * s,
      1.977998497 * l - 2.428592207 * m + 0.45059371 * s,
      0.025904029 * l + 0.782771736 * m - 0.808675765 * s,
    ]
  }
  const axis = (n: number) => (n > (6 / 29) ** 3 ? Math.cbrt(n) : (841 / 108) * n + 4 / 29)
  const x = axis((0.43606568 * r + 0.385147098 * g + 0.143066406 * b) / 0.9642)
  const y = axis(0.222488412 * r + 0.716873186 * g + 0.060607912 * b)
  const z = axis((0.013916015 * r + 0.097076415 * g + 0.714096065 * b) / 0.8251)
  return [(116 * y - 16) / 100, 500 * (x - y), 200 * (y - z)]
}

export function rgbToHsl([r, g, b]: number[]) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d
  return [((h + 6) % 6) * 60, d / (1 - Math.abs(2 * l - 1)), l]
}

export function hslToRgb(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l)
  return [0, 8, 4].map((n) => {
    const k = (((n + h / 30) % 12) + 12) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  })
}

export function rgbChannels(value: number) {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255]
}

function coordinates(space: string, value: number) {
  const rgb = rgbChannels(value).map((v) => v / 255)
  if (space === 'srgb') return rgb
  if (space === 'hsl') return rgbToHsl(rgb)
  const linear = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  if (space === 'srgb-linear') return linear
  if (space === 'display-p3') {
    const [r, g, b] = linear
    return [
      0.822547149 * r + 0.177678524 * g - 0.000004839 * b,
      0.03317983 * r + 0.966723779 * g - 0.000010078 * b,
      0.017070307 * r + 0.072381863 * g + 0.910398407 * b,
    ].map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  }
  const [l, a, b] = lab(linear, space.startsWith('ok'))
  if (space.endsWith('lab')) return [l, a, b]
  const gray = rgb[0] === rgb[1] && rgb[1] === rgb[2]
  return [l, gray ? 0 : Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI]
}

export function interpolate(space: string, left: number, right: number, x: number, y: number) {
  const u = x * (left & 255)
  const v = y * (right & 255)
  if (u + v === 0) return 0
  const a = coordinates(space, left)
  const b = coordinates(space, right)
  const mixed = a.map((n, i) => (n * u + b[i] * v) / (u + v))
  // The hue takes the shorter arc, bypassing alpha premultiplication.
  if (space === 'hsl' || space.endsWith('lch')) {
    const i = space === 'hsl' ? 0 : 2
    if (!a[1]) a[i] = b[i]
    if (!b[1]) b[i] = a[i]
    let delta = b[i] - a[i]
    if (Math.abs(delta) > 180) delta -= 360 * Math.sign(delta)
    mixed[i] = a[i] + (delta * y) / (x + y)
  }
  const [p, q, r] = mixed
  let rgb: number[] | undefined
  if (space === 'srgb') rgb = mixed
  else if (space === 'hsl') rgb = hslToRgb(p, q, r)
  else if (space.endsWith('lab')) rgb = labRgb(p, q, r, space === 'oklab')
  else if (space.endsWith('lch')) rgb = lchRgb(p, q, r, space === 'oklch')
  else rgb = profileRgb(space, mixed)
  if (!rgb?.every(Number.isFinite)) return
  const alpha = (u + v) / Math.max(1, x + y)
  return rgb.reduce((word, n) => word * 256 + Math.round(Math.fround(n * 255)), 0) * 256 + Math.round(alpha)
}
