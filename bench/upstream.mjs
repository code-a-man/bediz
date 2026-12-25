// Run unmodified AVA assertions from the local napi-rs checkout. Only
// redirect the public import and fixture directory and strip TypeScript in the temporary copy.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { resolve } from 'node:path'

const dir = '.build/napi-spec'
const [engine = 'bediz', group = 'default'] = process.argv.slice(2)
const groups = {
  default: [
    'dommatrix-init',
    'set-transform-dict',
    'path-transform',
    'path2d-add-path-matrix',
    'gradient-api',
    'gradient-live',
    'path2d-parse',
  ],
  avif: ['avif-encode', 'avif-chrome'],
  variable: ['variable-fonts', 'variable-fonts-chrome', 'spacing-units-chrome'],
  alpha: ['alpha-false'],
  settings: ['context-settings'],
  pdf: ['pdf', 'pdf-annotations'],
  pathkit: ['pathkit'],
  svgCanvas: ['canvas-class', 'svg-canvas'],
  fonts: ['issue-1329-font-cache', 'font-stretch-static', 'font-families', 'global-fonts'],
  svgImage: ['svg-image-size'],
  svgText: ['svg'],
  output: ['encode-chrome', 'issue-1313-encode-snapshot', 'issue-1312-encode-gc'],
  pending: ['async-encode-pending'],
  image: [
    'image-decode-cache',
    'draw-image-subpixel-chrome',
    'draw-canvas-isolation',
    'issue-1321-drawimage-snapshot',
  ],
  pattern: ['create-pattern-args', 'issue-1341-pattern-gc', 'pattern-p3-chrome'],
  shadow: ['shadow'],
  filter: ['filter-chrome', 'filter-parse-chrome'],
}
if (!['bediz', 'napi'].includes(engine) || !Object.hasOwn(groups, group)) {
  console.error('Usage: node bench/upstream.mjs [bediz|napi] [' + Object.keys(groups).join('|') + ']')
  process.exit(2)
}
const suites = groups[group]
const entry = engine === 'napi' ? '@napi-rs/canvas' : '../../../packages/bediz/dist/index.cjs'
const childEntry = resolve(
  engine === 'napi' ? 'node_modules/@napi-rs/canvas/index.js' : 'packages/bediz/dist/index.cjs',
)
mkdirSync(dir + '/test', { recursive: true })
const pdfDir = resolve(dir, 'pdf-' + engine)
if (group === 'pdf') mkdirSync(pdfDir, { recursive: true })
for (const name of suites) {
  const file = resolve('others/napi-rs-canvas/__test__/' + name + '.spec.ts')
  const source = readFileSync(file, 'utf8')
  if (name === 'pathkit' || name === 'svg-canvas') {
    mkdirSync(dir + '/test/snapshots', { recursive: true })
    writeFileSync(dir + '/test/snapshots/' + name + '.mjs.snap', readFileSync(file + '.snap'))
  }
  if (source.includes("from './font-fixtures'")) {
    const fixtures = readFileSync('others/napi-rs-canvas/__test__/font-fixtures.ts', 'utf8')
    writeFileSync(dir + '/test/font-fixtures.mjs', stripTypeScriptTypes(fixtures))
  }
  const setup = source.includes("import './use-system-text-renderer'") ? "api.setTextRenderer('system')" : ''
  const js = stripTypeScriptTypes(
    source
      .replace('import ava, { TestFn }', 'import ava, { type TestFn }')
      .replace("import './use-system-text-renderer'", ''),
  )

  const redirected = js.replace(
    /import (\{[^}]+\}) from '\.\.\/index(?:\.js)?'/,
    "import api from '" + entry + "'\nconst $1 = api\n" + setup,
  )
  if (js === redirected && !js.includes("require('./index.js')")) throw Error('Unknown import in ' + name)
  writeFileSync(
    dir + '/test/' + name + '.mjs',
    redirected
      .replaceAll("join(__dirname, 'pdf',", 'join(' + JSON.stringify(pdfDir) + ',')
      .replaceAll("from './font-fixtures'", "from './font-fixtures.mjs'")
      .replaceAll("join(__dirname, '..', 'index.js')", JSON.stringify(childEntry))
      .replaceAll("fileURLToPath(new URL('../index.js', import.meta.url))", JSON.stringify(childEntry))
      .replaceAll('fileURLToPath(import.meta.url)', JSON.stringify(file))
      .replaceAll("require('./index.js')", 'require(' + JSON.stringify(childEntry) + ')'),
  )
}
const result = spawnSync(
  'node_modules/.bin/ava',
  ['--verbose', '--serial', ...suites.map((name) => 'test/' + name + '.mjs')],
  { cwd: dir, stdio: 'inherit' },
)
if (result.error) throw result.error
process.exitCode = result.status ?? 1
