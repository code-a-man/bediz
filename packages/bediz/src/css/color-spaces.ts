// Canvas converts ICC profiles through XYZ D50. Both the intermediate XYZ
// value and the final byte depend on float32 rounding at each operation.
const f = Math.fround
const inverseGamma = f(1 / f(2.4))

function product(a: number, b: number) {
  return f(f(a) * f(b))
}

function transform(matrix: number[][], [x, y, z]: number[]) {
  return matrix.map(([a, b, c]) => f(f(product(a, x) + product(b, y)) + product(c, z)))
}

function encode(v: number) {
  if (v <= 0) return 0
  if (v >= 1) return 1
  if (v <= 0.003130805) return product(12.92, v)
  // Inverting the sRGB profile folds 1.055 into the base before the power.
  const base = product(1.13711905, v)
  return f(f(base ** inverseGamma) - f(0.0550000668))
}

// Canvas uses a faster inverse transfer for direct srgb-linear input.
// Mineiro's log2 and exp2 fits operate on a biased IEEE 754 exponent and
// a normalized mantissa. Keep rounding explicit near half-byte boundaries.
function encodeLinear(v: number) {
  if (v <= 0.003130805 || v >= 1) return encode(v)
  const x = product(1.13728333, v)
  const e = Math.floor(Math.log2(x))
  const m = x / 2 ** (e + 1)
  const biased = f(e + 126 + 2 * m)
  const slope = f(f(biased - f(124.22551499)) - product(1.498030302, m))
  const log = f(slope - f(f(1.72587999) / f(f(0.3520887068) + m)))

  const p = f(log * inverseGamma)
  const r = f(p - Math.floor(p))
  const offset = f(f(p + f(121.2740575)) - product(1.49012907, r))
  const exponent = f(offset + f(f(27.7280233) / f(f(4.84252568) - r)))
  const integer = Math.floor(exponent)
  return f(2 ** (integer - 127) * (1 + exponent - integer) - f(0.0549697876))
}

function linear(profile: string, value: number) {
  const n = Math.abs(f(value))
  const sign = Math.sign(value)
  switch (profile) {
    case 'display-p3': {
      if (n <= f(0.04045)) return product(value, 1 / 12.92)
      const base = f(product(n, 1 / 1.055) + f(0.055 / 1.055))
      return sign * f(base ** f(2.4))
    }
    case 'a98-rgb':
      return sign * f(n ** f(2.2))
    case 'prophoto-rgb':
      return sign * f(n ** f(1.8))
    case 'rec2020': {
      if (n <= f(0.0812429)) return product(value, 0.222222)
      const base = f(product(n, 0.909672) + f(0.0903276))
      return sign * f(base ** f(2.22222))
    }
    default:
      return f(value)
  }
}

const toSrgb = [
  [3.13411212, -1.61739242, -0.490633398],
  [-0.978787303, 1.91627955, 0.0334547125],
  [0.0719830468, -0.228985846, 1.40538514],
]

const matrices = new Map([
  [
    'display-p3',
    [
      [0.515102, 0.291965, 0.157153],
      [0.241182, 0.692236, 0.0665819],
      [-0.00104941, 0.0418818, 0.784378],
    ],
  ],
  [
    'a98-rgb',
    [
      [0.609741211, 0.205276489, 0.149185181],
      [0.31111145, 0.625671387, 0.0632171631],
      [0.0194702148, 0.0608673096, 0.744567871],
    ],
  ],
  [
    'prophoto-rgb',
    [
      [0.797670066, 0.135193929, 0.0313559547],
      [0.288039029, 0.711874485, 8.66089613e-5],
      [2.4203527e-7, -1.43554712e-6, 0.825211167],
    ],
  ],
  [
    'rec2020',
    [
      [0.673459, 0.165661, 0.1251],
      [0.279033, 0.675338, 0.0456288],
      [-0.00193139, 0.0299794, 0.797162],
    ],
  ],
  [
    'xyz-d65',
    [
      [1.04785728, 0.0229073241, -0.0501622185],
      [0.0295704473, 0.990475655, -0.0170615129],
      [-0.00924047269, 0.0150529221, 0.751970947],
    ],
  ],
])

export function profileRgb(profile: string, channels: number[]) {
  if (profile === 'srgb-linear') return channels.map(encodeLinear)
  let xyz = channels
  if (profile !== 'xyz-d50') {
    const m = matrices.get(profile === 'xyz' ? 'xyz-d65' : profile)
    if (!m) return
    xyz = transform(
      m,
      channels.map((v) => linear(profile, v)),
    )
  }
  return transform(toSrgb, xyz).map(encode)
}

const lmsToD65 = [
  [1.22687995, -0.557815015, 0.281391054],
  [-0.0405757651, 1.11228681, -0.0717110634],
  [-0.0763729513, -0.421493292, 1.58692396],
]
const oklabToLms = [
  [1, 0.396337792, 0.215803758],
  [1, -0.105561342, -0.0638541748],
  [1, -0.0894841821, -1.29148554],
]
function cube(t: number) {
  return f(f(t * t) * t)
}
function labAxis(t: number) {
  return t > 6 / 29 ? cube(t) : f(f(108 / 841) * f(t - f(4 / 29)))
}

export function labRgb(light: number, a: number, b: number, ok: boolean) {
  if (ok) {
    const lms = transform(oklabToLms, [light, a, b]).map(cube)
    return profileRgb('xyz-d65', transform(lmsToD65, lms))
  }
  const y = f(f(f(light * 100) + 16) / 116)
  return profileRgb('xyz-d50', [
    product(0.9642, labAxis(f(y + f(f(a) / 500)))),
    labAxis(y),
    product(0.8251, labAxis(f(y - f(f(b) / 200)))),
  ])
}

export function lchRgb(light: number, chroma: number, degrees: number, ok: boolean) {
  const angle = f(product(degrees, Math.PI) / 180)
  return labRgb(light, product(chroma, Math.cos(angle)), product(chroma, Math.sin(angle)), ok)
}
