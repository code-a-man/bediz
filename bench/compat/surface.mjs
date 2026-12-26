// Inspect property descriptors without invoking getters on uninitialized native objects.
function members(object) {
  const result = {}
  for (let obj = object; obj && obj !== Object.prototype && obj !== Function.prototype; obj = Object.getPrototypeOf(obj)) {
    for (const [name, desc] of Object.entries(Object.getOwnPropertyDescriptors(obj))) {
      if (name.startsWith('_') || name === 'constructor' || Object.hasOwn(result, name)) continue
      if (typeof obj === 'function' && ['length', 'name', 'prototype', 'arguments', 'caller'].includes(name)) continue
      result[name] = typeof desc.value === 'function' ? 'method' : 'property'
    }
  }
  return result
}

export function surface(module, adapter) {
  const api = module.default
  const canvas = api.createCanvas(8, 8)
  const ctx = canvas.getContext('2d')
  const objects = {
    Canvas: canvas,
    SvgCanvas: api.createCanvas(8, 8, api.SvgExportFlag.NoPrettyXML),
    SKRSContext2D: ctx,
    TextMetrics: ctx.measureText('A'),
    CanvasGradient: ctx.createLinearGradient(0, 0, 1, 1),
    CanvasPattern: ctx.createPattern(canvas, 'repeat'),
    ImageData: ctx.createImageData(1, 1),
    Image: new api.Image(),
    Path2D: new api.Path2D(),
    GlobalFonts: api.GlobalFonts,
    PDFDocument: api.PDFDocument.prototype,
    LottieAnimation: api.LottieAnimation?.prototype,
    GifEncoder: api.GifEncoder?.prototype,
    FontKey: api.FontKey.prototype,
    DOMMatrix: new api.DOMMatrix(),
    DOMPoint: new api.DOMPoint(),
    DOMRect: new api.DOMRect(),
  }
  const groups = { CommonJS: {}, ESM: {} }
  for (const [name, value] of Object.entries(api)) {
    groups.CommonJS[name] = typeof value
    if (typeof value === 'function') {
      const statics = members(value)
      if (Object.keys(statics).length) groups[name + ' static'] = statics
    } else if (name !== 'GlobalFonts') {
      groups[name] = Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'number'))
    }
  }
  groups['node-canvas CommonJS'] = {}
  groups['node-canvas ESM'] = {}
  for (const [name, value] of Object.entries(adapter.default)) groups['node-canvas CommonJS'][name] = typeof value
  for (const [entry, group] of [[module, groups.ESM], [adapter, groups['node-canvas ESM']]]) {
    for (const [name, value] of Object.entries(entry)) {
      if (name !== 'default' && name !== 'module.exports') group[name] = typeof value
    }
  }
  for (const [name, obj] of Object.entries(objects)) groups[name] = members(obj)
  return groups
}

export function compareSurface(reference, bediz) {
  const differences = []
  for (const [group, entries] of Object.entries(reference)) {
    // An entirely absent class or enum is already counted as a missing export.
    const owner = group.replace(/ static$/, '')
    if (Object.hasOwn(reference.CommonJS, owner) && !Object.hasOwn(bediz.CommonJS, owner)) continue
    for (const [key, expected] of Object.entries(entries)) {
      const actual = bediz[group]?.[key] ?? null
      if (actual !== expected) differences.push({ group, key, expected, actual })
    }
  }
  return differences
}
