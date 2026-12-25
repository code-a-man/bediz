// CSS names from color-name 1.1.4 (MIT). See vendor/color-name.LICENSE.
const names = new Map(
  Object.entries({
    aliceblue: 0xf0f8ffff,
    antiquewhite: 0xfaebd7ff,
    aqua: 0x00ffffff,
    aquamarine: 0x7fffd4ff,
    azure: 0xf0ffffff,
    beige: 0xf5f5dcff,
    bisque: 0xffe4c4ff,
    black: 0x000000ff,
    blanchedalmond: 0xffebcdff,
    blue: 0x0000ffff,
    blueviolet: 0x8a2be2ff,
    brown: 0xa52a2aff,
    burlywood: 0xdeb887ff,
    cadetblue: 0x5f9ea0ff,
    chartreuse: 0x7fff00ff,
    chocolate: 0xd2691eff,
    coral: 0xff7f50ff,
    cornflowerblue: 0x6495edff,
    cornsilk: 0xfff8dcff,
    crimson: 0xdc143cff,
    cyan: 0x00ffffff,
    darkblue: 0x00008bff,
    darkcyan: 0x008b8bff,
    darkgoldenrod: 0xb8860bff,
    darkgray: 0xa9a9a9ff,
    darkgreen: 0x006400ff,
    darkgrey: 0xa9a9a9ff,
    darkkhaki: 0xbdb76bff,
    darkmagenta: 0x8b008bff,
    darkolivegreen: 0x556b2fff,
    darkorange: 0xff8c00ff,
    darkorchid: 0x9932ccff,
    darkred: 0x8b0000ff,
    darksalmon: 0xe9967aff,
    darkseagreen: 0x8fbc8fff,
    darkslateblue: 0x483d8bff,
    darkslategray: 0x2f4f4fff,
    darkslategrey: 0x2f4f4fff,
    darkturquoise: 0x00ced1ff,
    darkviolet: 0x9400d3ff,
    deeppink: 0xff1493ff,
    deepskyblue: 0x00bfffff,
    dimgray: 0x696969ff,
    dimgrey: 0x696969ff,
    dodgerblue: 0x1e90ffff,
    firebrick: 0xb22222ff,
    floralwhite: 0xfffaf0ff,
    forestgreen: 0x228b22ff,
    fuchsia: 0xff00ffff,
    gainsboro: 0xdcdcdcff,
    ghostwhite: 0xf8f8ffff,
    gold: 0xffd700ff,
    goldenrod: 0xdaa520ff,
    gray: 0x808080ff,
    green: 0x008000ff,
    greenyellow: 0xadff2fff,
    grey: 0x808080ff,
    honeydew: 0xf0fff0ff,
    hotpink: 0xff69b4ff,
    indianred: 0xcd5c5cff,
    indigo: 0x4b0082ff,
    ivory: 0xfffff0ff,
    khaki: 0xf0e68cff,
    lavender: 0xe6e6faff,
    lavenderblush: 0xfff0f5ff,
    lawngreen: 0x7cfc00ff,
    lemonchiffon: 0xfffacdff,
    lightblue: 0xadd8e6ff,
    lightcoral: 0xf08080ff,
    lightcyan: 0xe0ffffff,
    lightgoldenrodyellow: 0xfafad2ff,
    lightgray: 0xd3d3d3ff,
    lightgreen: 0x90ee90ff,
    lightgrey: 0xd3d3d3ff,
    lightpink: 0xffb6c1ff,
    lightsalmon: 0xffa07aff,
    lightseagreen: 0x20b2aaff,
    lightskyblue: 0x87cefaff,
    lightslategray: 0x778899ff,
    lightslategrey: 0x778899ff,
    lightsteelblue: 0xb0c4deff,
    lightyellow: 0xffffe0ff,
    lime: 0x00ff00ff,
    limegreen: 0x32cd32ff,
    linen: 0xfaf0e6ff,
    magenta: 0xff00ffff,
    maroon: 0x800000ff,
    mediumaquamarine: 0x66cdaaff,
    mediumblue: 0x0000cdff,
    mediumorchid: 0xba55d3ff,
    mediumpurple: 0x9370dbff,
    mediumseagreen: 0x3cb371ff,
    mediumslateblue: 0x7b68eeff,
    mediumspringgreen: 0x00fa9aff,
    mediumturquoise: 0x48d1ccff,
    mediumvioletred: 0xc71585ff,
    midnightblue: 0x191970ff,
    mintcream: 0xf5fffaff,
    mistyrose: 0xffe4e1ff,
    moccasin: 0xffe4b5ff,
    navajowhite: 0xffdeadff,
    navy: 0x000080ff,
    oldlace: 0xfdf5e6ff,
    olive: 0x808000ff,
    olivedrab: 0x6b8e23ff,
    orange: 0xffa500ff,
    orangered: 0xff4500ff,
    orchid: 0xda70d6ff,
    palegoldenrod: 0xeee8aaff,
    palegreen: 0x98fb98ff,
    paleturquoise: 0xafeeeeff,
    palevioletred: 0xdb7093ff,
    papayawhip: 0xffefd5ff,
    peachpuff: 0xffdab9ff,
    peru: 0xcd853fff,
    pink: 0xffc0cbff,
    plum: 0xdda0ddff,
    powderblue: 0xb0e0e6ff,
    purple: 0x800080ff,
    rebeccapurple: 0x663399ff,
    red: 0xff0000ff,
    rosybrown: 0xbc8f8fff,
    royalblue: 0x4169e1ff,
    saddlebrown: 0x8b4513ff,
    salmon: 0xfa8072ff,
    sandybrown: 0xf4a460ff,
    seagreen: 0x2e8b57ff,
    seashell: 0xfff5eeff,
    sienna: 0xa0522dff,
    silver: 0xc0c0c0ff,
    skyblue: 0x87ceebff,
    slateblue: 0x6a5acdff,
    slategray: 0x708090ff,
    slategrey: 0x708090ff,
    snow: 0xfffafaff,
    springgreen: 0x00ff7fff,
    steelblue: 0x4682b4ff,
    tan: 0xd2b48cff,
    teal: 0x008080ff,
    thistle: 0xd8bfd8ff,
    tomato: 0xff6347ff,
    turquoise: 0x40e0d0ff,
    violet: 0xee82eeff,
    wheat: 0xf5deb3ff,
    white: 0xffffffff,
    whitesmoke: 0xf5f5f5ff,
    yellow: 0xffff00ff,
    yellowgreen: 0x9acd32ff,
    transparent: 0,
    currentcolor: 255,
  }),
)

function clamp(n: number) {
  return Math.min(1, Math.max(0, n))
}
function channel(v: string, scale: number) {
  if (v === 'none') return 0
  if (!/^[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?%?$/.test(v)) return NaN
  return clamp(v.endsWith('%') ? Number(v.slice(0, -1)) / 100 : Number(v) / scale)
}
function hueDegrees(value: string) {
  const hue = /^([+-]?(?:\d*\.)?\d+)(deg|grad|turn|rad)?$/.exec(value)
  if (!hue) return NaN
  return (
    Number(hue[1]) *
    (hue[2] === 'turn' ? 360 : hue[2] === 'rad' ? 180 / Math.PI : hue[2] === 'grad' ? 0.9 : 1)
  )
}

// OKLCH to linear sRGB through the OKLab cone response, then encode sRGB.
function oklch(values: string[]) {
  const light = channel(values[0], 1)
  const chroma = values[1].endsWith('%') ? channel(values[1], 1) * 0.4 : Math.max(0, Number(values[1]))
  const hue = (hueDegrees(values[2]) * Math.PI) / 180
  const a = chroma * Math.cos(hue)
  const b = chroma * Math.sin(hue)
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => clamp(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
}

// Non-nested sRGB mixtures interpolate premultiplied channels.
function mixture(s: string): number | undefined {
  const m = /^color-mix\(in\s+srgb\s*,\s*((?:[^,()]|\([^()]*\))+)\s*,\s*((?:[^,()]|\([^()]*\))+)\)$/.exec(s)
  if (!m) return
  const part = (v: string) => {
    const amount = /\s+([\d.]+)%$/.exec(v.trim())
    const value = color(amount ? v.slice(0, amount.index) : v)
    return { value, weight: amount ? Number(amount[1]) / 100 : undefined }
  }
  const a = part(m[1]),
    b = part(m[2])
  if (a.value === undefined || b.value === undefined) return
  const x = a.weight ?? 1 - (b.weight ?? 0.5)
  const y = b.weight ?? 1 - x
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1 && x + y > 0)) return
  const u = x * (a.value & 255),
    v = y * (b.value & 255)
  if (u + v === 0) return 0
  let word = 0
  for (const shift of [24, 16, 8]) {
    const sum = ((a.value >>> shift) & 255) * u + ((b.value >>> shift) & 255) * v
    word = word * 256 + Math.round(sum / (u + v))
  }
  return word * 256 + Math.round((u + v) / Math.max(1, x + y))
}

export function color(style: string): number | undefined {
  const css = style.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, '').toLowerCase()
  const named = names.get(css)
  if (named !== undefined) return named
  const s = css.includes('/*') ? css.replace(/\/\*[\s\S]*?\*\//g, ' ').trim() : css
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(s)) {
    const hex = s.length < 6 ? s.slice(1).replace(/./g, '$&$&') : s.slice(1)
    return Number.parseInt(hex.length === 6 ? `${hex}ff` : hex, 16)
  }
  if (s.startsWith('color-mix(')) return mixture(s)
  if (s.startsWith('rgb(from ')) {
    const relative = /^rgb\(from\s+(\w+\([^()]*\)|[^()\s]+)\s+([^()]+)\)$/.exec(s)
    if (!relative) return
    const base = color(relative[1])
    if (base === undefined) return
    const channels = [base >>> 24, (base >>> 16) & 255, (base >>> 8) & 255]
    const rgb = relative[2].replace(/\b[rgb]\b/g, (k) => String(channels['rgb'.indexOf(k)]))
    const alpha = rgb.includes('/') ? '' : ` / ${(base & 255) / 255}`
    return color(`rgb(${rgb}${alpha})`)
  }
  const match = /^(rgb|hsl|hwb|oklch|color)a?\(([^()]*)\)?$/.exec(s)
  if (!match) return
  const raw = match[2].trim()
  const modern = match[1] !== 'rgb' && match[1] !== 'hsl'
  if (modern && (raw.includes(',') || !s.startsWith(`${match[1]}(`))) return
  const comma = raw.includes(',')
  const parts = comma ? raw.split(/\s*,\s*/) : raw.split(/\s*\/\s*/)
  if (!comma && parts.length > 2) return
  const values = comma ? parts.slice(0, 3) : parts[0].split(/\s+/)
  if (match[1] === 'color' && values.shift() !== 'srgb') return
  if (values.length !== 3 || parts.length > 4 || (comma && parts.includes('none'))) return
  const alpha = channel(parts[comma ? 3 : 1] ?? '1', 1)
  let rgb: number[]
  if (match[1] === 'rgb') {
    if (comma && values.some((v) => v.endsWith('%') !== values[0].endsWith('%'))) return
    rgb = values.map((v) => channel(v, 255))
  } else if (match[1] === 'color') {
    rgb = values.map((v) => channel(v, 1))
  } else if (match[1] === 'oklch') {
    rgb = oklch(values)
  } else {
    const h = hueDegrees(values[0])
    if (comma && (!values[1].endsWith('%') || !values[2].endsWith('%'))) return
    const hwb = match[1] === 'hwb'
    const l = hwb ? 0.5 : channel(values[2], 100)
    const a = hwb ? 0.5 : channel(values[1], 100) * Math.min(l, 1 - l)
    rgb = [0, 8, 4].map((n) => {
      const k = (((n + h / 30) % 12) + 12) % 12
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    })
    if (hwb) {
      const white = channel(values[1], 100)
      const black = channel(values[2], 100)
      rgb = rgb.map((v) => (white + black >= 1 ? white / (white + black) : white + v * (1 - white - black)))
    }
  }
  if (!rgb.every(Number.isFinite) || !Number.isFinite(alpha)) return
  return [...rgb, alpha].reduce((word, v) => word * 256 + Math.round(255 * v), 0)
}
