import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const file = fileURLToPath(new URL('../../../assets/SpaceGrotesk-Bold.ttf', import.meta.url))
const face = readFileSync(file)
const alias = 'DeepAudit'
const metrics = ['width', 'actualBoundingBoxLeft', 'actualBoundingBoxRight', 'actualBoundingBoxAscent',
  'actualBoundingBoxDescent', 'fontBoundingBoxAscent', 'fontBoundingBoxDescent', 'alphabeticBaseline',
  'emHeightAscent', 'emHeightDescent', 'hangingBaseline', 'ideographicBaseline']

function withFace(api, run) {
  const key = api.GlobalFonts.register(face, alias)
  if (!key) throw new Error('Font registration failed')
  try { return run() }
  finally { api.GlobalFonts.remove(key) }
}

function setup(c) {
  c.font = 'bold 24px "' + alias + '"'
  c.lang = 'en'
}

export function text({ test, draw }) {
  for (const source of ['buffer', 'path', 'mixed']) {
    test('fonts/ownership/' + source, api => {
      const f = api.GlobalFonts
      const first = source === 'buffer' ? f.register(face, alias) : f.registerFromPath(file, alias)
      const second = source === 'path' ? f.registerFromPath(file, alias + '2') : f.register(face, alias + '2')
      return [f.remove(first), f.has(alias + '2'), f.remove(second)]
    })
  }
  test('fonts/lifecycle', api => {
    const f = api.GlobalFonts
    const key = f.registerFromPath(file, alias)
    const other = f.register(face, alias + '2')
    const registered = [f.has(alias), f.setAlias(alias, 'CopyAudit'), f.has('CopyAudit'),
      f.hasVariations(alias, 700, 5, 0), f.getVariationAxes(alias, 700, 5, 0)]
    return [...registered, f.removeBatch([key, other]), f.has(alias), f.has('CopyAudit')]
  })
  for (const mode of ['portable', 'system']) {
    for (const sample of ['Bediz', 'İzmir', 'Hello', 'ABC 123', 'AV ffi', 'e\u0301', 'سلام', 'किताब', 'אב 42', '👩‍💻']) {
      const id = mode + '/' + sample
      function run(api, callback) {
        const previous = api.getTextRenderer()
        api.setTextRenderer(mode)
        try {
          return withFace(api, () => {
            const c = api.createCanvas(144, 44).getContext('2d')
            setup(c)
            return callback(c)
          })
        } finally { api.setTextRenderer(previous) }
      }
      test('metrics/' + id, api => run(api, c => {
        const m = c.measureText(sample)
        return Object.fromEntries(metrics.map(name => [name, m[name] == null ? null : +m[name].toFixed(3)]))
      }))
      draw('text/' + id, (dest, api) => run(api, c => {
        c.fillText(sample, 8, 30)
        dest.drawImage(c.canvas, 0, 0)
      }), 144, 44)
    }
  }
  for (const [key, setting] of Object.entries({
    letterSpacing: '2px', wordSpacing: '5px', textBaseline: 'middle', textAlign: 'center',
    fontKerning: 'none', direction: 'rtl', fontVariantCaps: 'small-caps', fontStretch: 'condensed',
    fontFeatureSettings: '"liga" 0', textRendering: 'geometricPrecision',
  })) {
    draw('typography/' + key, (c, api) => withFace(api, () => {
      setup(c)
      c[key] = setting
      c.strokeText('AV ffi', 72, 26, 64)
    }), 144, 48)
  }
  test('fonts/outlines', api => withFace(api, () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="40"><text x="0" y="26" font-family="' +
      alias + '">Bediz</text></svg>'
    const result = api.convertSVGTextToPath(svg).toString()
    return { text: result.includes('<text'), path: result.includes('<path') }
  }))
  draw('scenario/profile', (c, api) => withFace(api, () => {
    c.fillStyle = '#17181c'
    c.roundRect(0, 0, 240, 80, 12)
    c.fill()
    c.beginPath()
    c.arc(40, 40, 26, 0, 2 * Math.PI)
    c.fillStyle = '#e23050'
    c.fill()
    setup(c)
    c.fillStyle = 'white'
    c.fillText('Mira', 80, 38)
    c.fillStyle = '#454851'
    c.fillRect(80, 52, 140, 6)
    c.fillStyle = '#e23050'
    c.fillRect(80, 52, 105, 6)
  }), 240, 80)
  draw('scenario/watermark', (c, api) => withFace(api, () => {
    const g = c.createLinearGradient(0, 0, 180, 120)
    g.addColorStop(0, '#152238')
    g.addColorStop(1, '#dc3545')
    c.fillStyle = g
    c.fillRect(0, 0, 180, 120)
    setup(c)
    c.translate(90, 60)
    c.rotate(-.45)
    c.textAlign = 'center'
    c.globalAlpha = .55
    c.fillStyle = 'white'
    c.fillText('PREVIEW', 0, 8)
  }), 180, 120)
  // Run last. The registry belongs to this audit process and is shared by its canvases.
  test('fonts/catalog', api => {
    const f = api.GlobalFonts
    api.clearAllCache()
    f.removeAll()
    const empty = f.families.length
    const fromDirectory = f.loadFontsFromDir(dirname(file))
    const removed = f.removeAll()
    f.enableSystemFonts([])
    const loaded = f.loadSystemFonts()
    return { empty, fromDirectory, removed, loaded, families: f.families.length }
  })
}
