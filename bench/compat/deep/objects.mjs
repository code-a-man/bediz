function errorName(call) {
  try { call(); return 'accepted' } catch (e) { return e.name }
}

const invalid = {
  arc: c => c.arc(1, 1, -2, 0, 1),
  arcTo: c => c.arcTo(1, 1, 3, 4, -1),
  ellipse: c => c.ellipse(2, 2, -1, 1, 0, 0, 1),
  gradient: c => c.createRadialGradient(0, 0, -1, 1, 1, 1),
  stop: c => c.createLinearGradient(0, 0, 2, 3).addColorStop(1.05, 'red'),
  radii: c => c.roundRect(0, 0, 4, 4, [-1]),
  empty: c => c.roundRect(0, 0, 4, 4, []),
  dash: c => c.setLineDash([-1, 2]),
  repeat: c => c.createPattern(c.canvas, 'bad'),
  read: c => c.getImageData(0, 0, 0, 2),
  dimensions: c => c.createImageData(0, 2),
  path: (_, m) => new m.Path2D('M2 2 Q1'),
  data: (_, m) => new m.ImageData(new Uint8ClampedArray(7), 2),
  imageOptions: (_, m) => new m.Image(4, 4, { colorSpace: 'display-p3' }),
  matrix: (_, m) => new m.DOMMatrix([1, 2, 3]),
  mime: c => c.canvas.toBuffer('image/unavailable'),
}

const paths = {
  simplify: p => p.simplify(),
  asWinding: p => p.asWinding(),
  stroke: p => p.stroke({ width: 3 }),
  trim: p => p.trim(.1, .7),
  complement: p => p.trim(.1, .7, true),
  dash: p => p.dash(4, 3, 2),
  round: p => p.round(2),
  transform: p => p.transform({ a: .75, b: .2, c: -.1, d: .8, e: 3, f: 1 }),
}
function path(api, method) {
  const p = new api.Path2D('M3 4 L25 5 Q30 22 20 25 L4 24 Z M9 8 L10 19 L16 9 Z')
  if (Object.hasOwn(api.PathOp, method)) {
    const other = new api.Path2D()
    other.rect(13, 12, 16, 16)
    p.op(other, api.PathOp[method])
  } else paths[method](p)
  return p
}
function hitGrid(c, p) {
  const rows = []
  for (let y = 1.25; y < 32; y += 2) {
    let row = ''
    for (let x = 1.25; x < 32; x += 2) {
      row += (c.isPointInPath(p, x, y) ? 1 : 0) + (c.isPointInStroke(p, x, y) ? 2 : 0)
    }
    rows.push(row)
  }
  return rows
}

export function objects({ test, draw, reference }) {
  for (const [name, call] of Object.entries(invalid)) {
    test('exceptions/' + name, api => {
      const c = api.createCanvas(4, 4).getContext('2d')
      return errorName(() => call(c, api))
    })
  }
  for (const [key, value] of Object.entries({
    lineWidth: 0, lineCap: 'invalid', lineJoin: 'invalid', globalAlpha: 2, miterLimit: -1,
    shadowBlur: -1, filter: 'unknown(1)', globalCompositeOperation: 'invalid', font: 'unknown',
    textAlign: 'bad', direction: 'bad', imageSmoothingQuality: 'bad', letterSpacing: '3em',
  })) {
    test('setter/' + key, api => {
      const c = api.createCanvas(8, 8).getContext('2d')
      const error = errorName(() => { c[key] = value })
      return [error, c[key]]
    })
  }
  for (const args of [[], [0, 0], [3.9, 5.7], [NaN, NaN], [.25, .25], [-.25, -.25], [Infinity, -Infinity], [-1, -1], [undefined, 18]]) {
    test('dimensions/' + String(args), api => {
      const canvas = api.createCanvas(...args)
      return [canvas.width, canvas.height]
    })
  }
  test('context/dimension-setters', api => {
    const canvas = api.createCanvas(4, 4)
    return [0, NaN, .25, -.25, Infinity, -Infinity, -1, 3.9].map(size => {
      canvas.width = size
      canvas.height = size
      return [canvas.width, canvas.height]
    })
  })
  test('context/identity', api => {
    const canvas = api.createCanvas(4, 4)
    const svg = api.createCanvas(4, 4, api.SvgExportFlag.NoPrettyXML)
    const c = canvas.getContext('2d')
    return [c.canvas === canvas, canvas.getContext('2d') === c, c.isContextLost(),
      ...[canvas, svg].flatMap(obj => [obj instanceof api.Canvas, obj instanceof api.CanvasElement])]
  })
  test('context/resize', api => {
    const c = api.createCanvas(8, 8).getContext('2d')
    c.fillStyle = '#123456'
    c.fillRect(0, 0, 5, 5)
    c.setLineDash([2, 3, 4])
    c.scale(2, 2)
    c.save()
    c.canvas.width = 8
    c.restore()
    return [c.fillStyle, c.getLineDash(), c.getTransform().toString(), [...c.getImageData(1, 1, 1, 1).data]]
  })
  test('context/transform', api => {
    const c = api.createCanvas(8, 8).getContext('2d')
    c.setTransform(2, 0, 0, 3, 3, 1)
    c.transform(1, .5, 0, 1, 0, 0)
    const t = c.getTransform()
    c.resetTransform()
    c.setTransform(t)
    return [c.getTransform().toJSON(), c.getContextAttributes()]
  })
  for (const method of [...Object.keys(paths), ...Object.keys(reference.PathOp)]) {
    draw('path/' + method, (c, api) => c.fill(path(api, method)))
    test('hit/' + method, api => hitGrid(api.createCanvas(32, 32).getContext('2d'), path(api, method)))
    test('bounds/' + method, api => {
      const p = path(api, method)
      return [...p.getBounds(), ...p.computeTightBounds()].map(x => +x.toFixed(3))
    })
  }
  for (const method of Object.keys(reference.PathOp)) {
    for (const rule of ['nonzero', 'evenodd']) {
      test('interior/' + method + '/' + rule, api => {
        const c = api.createCanvas(32, 32).getContext('2d')
        const p = path(api, method)
        return [11.25, 17.25].map(x => c.isPointInPath(p, x, x, rule))
      })
    }
  }
  for (const name of Object.keys(reference.FillType)) {
    test('winding/' + name, api => {
      const p = new api.Path2D()
      p.addPath(new api.Path2D('M0 0H8V8H0Z'), new api.DOMMatrix().translate(1, 2))
      p.setFillType(api.FillType[name])
      return [p.getFillType(), p.getFillTypeString(), p.equals(new api.Path2D(p)), p.toSVGString(),
        ...[4, 11].map(x => p.isPointInPath(x, x, p.getFillType()))]
    })
  }
  const ops = {
    translate: [5, 6, 7], rotate: [23, 45, 60], rotateAxisAngle: [1, 0, 0, 45],
    rotateFromVector: [2, 3], scale: [4, 3, 2], scale3d: [2], skewX: [22], skewY: [11],
    flipX: [], flipY: [], inverse: [], invertSelf: [], setMatrixValue: ['matrix(1,2,3,4,5,6)'],
    multiply: [], preMultiplySelf: [],
  }
  for (const [op, args] of Object.entries(ops)) {
    for (const name of [op, op + 'Self']) {
      if (!reference.DOMMatrix.prototype[name]) continue
      test('matrix/' + name, api => {
        const m = new api.DOMMatrix([2, 0, 0, 1, 3, 4])
        const result = m[name](...(/multiply/i.test(op) ? [new api.DOMMatrix().scale(3)] : args))
        return [result === m, result.toJSON(), result.toString(), result.transformPoint({ x: 2, y: 7 }).toJSON()]
      })
    }
  }
  test('matrix/conversions', api => {
    const matrix = api.DOMMatrix.fromMatrix(new api.DOMMatrix().translate(1, 2))
    return [api.DOMMatrix.fromFloat32Array(matrix.toFloat32Array()).toJSON(),
      api.DOMMatrix.fromFloat64Array(matrix.toFloat64Array()).toJSON(),
      api.DOMPoint.fromPoint({ x: 3, y: 5 }).matrixTransform(matrix).toJSON(),
      api.DOMRect.fromRect({ x: 2, y: 1, width: -3, height: 3 }).toJSON()]
  })
  test('matrix/dump', api => {
    const info = console.info
    const calls = []
    try {
      console.info = rows => calls.push(rows.map(row => [...row]))
      new api.DOMMatrix().translate(1, 2).dump()
      return calls
    } finally { console.info = info }
  })
}
