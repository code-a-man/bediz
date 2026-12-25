// Assemble the release from both native builds while keeping the workspace private.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const source = join(root, 'packages/bediz')
const output = join(root, 'out')
const toolchain = process.env.BEDIZ_BLOOD_DIR ?? join(homedir(), '.blood/toolchains/v0.0.22')
const temp = mkdtempSync(join(tmpdir(), 'bediz-pack-'))
const stage = join(temp, 'package')
try {
  mkdirSync(stage)
  const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
  for (const key of ['private', 'scripts', 'devDependencies', 'files']) delete manifest[key]
  writeFileSync(join(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  function copy(from, file, to = file) {
    mkdirSync(dirname(join(stage, to)), { recursive: true })
    copyFileSync(join(from, file), join(stage, to))
  }
  copy(root, 'LICENSE')
  copy(root, 'NOTICE')
  copy(source, 'README.md')
  for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'UNICODE-LICENSE.txt']) {
    copy(toolchain, name, `vendor/blood/${name}`)
  }
  for (const file of globSync(['vendor/*LICENSE', 'src/**/*.ts'], { cwd: source })) copy(source, file)
  copy(source, 'vendor/geometry.cjs')
  copy(source, 'vendor/geometry.d.cts')
  // Blood requires a source file in each workspace member, including examples.
  const native = globSync(
    ['src/**/*.blood', 'bindings/node/*.blood', 'bindings/node/*.c'],
    { cwd: root, exclude: ['src/examples/**', '**/*_tests.blood', '**/.blood/**'] },
  )
  for (const file of [
    'workspace.blood',
    'package.lock',
    'src/examples/package.blood',
    'src/examples/surface.blood',
    'bindings/node/build.sh',
    ...native,
  ]) {
    copy(root, file, `native/${file}`)
  }
  // Generate the JavaScript from the same sources we ship. Ignore stale local bundles.
  const build = join(temp, 'build')
  execFileSync(join(source, 'node_modules/.bin/tsdown'), ['--out-dir', build], {
    cwd: source, stdio: 'inherit',
  })
  for (const file of ['index.cjs', 'binding.cjs', 'worker.cjs', 'index.d.cts']) {
    copy(build, file, `dist/${file}`)
  }
  for (const platform of ['darwin-arm64', 'linux-x64']) {
    const file = `dist/bediz.${platform}.node`
    const header = readFileSync(join(source, file))
    const valid =
      platform === 'linux-x64'
        ? header.readUInt32LE() === 0x464c457f && header.readUInt16LE(18) === 62
        : header.readUInt32LE() === 0xfeedfacf && header.readUInt32LE(4) === 0x0100000c
    if (!valid) throw new Error(`Unexpected native target for ${file}`)
    copy(source, file)
  }
  const archive = execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', temp], {
    cwd: stage,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim()
  writeFileSync(join(temp, 'package.json'), '{"private":true}')
  copyFileSync(join(import.meta.dirname, 'smoke.mjs'), join(temp, 'smoke.mjs'))
  const run = { cwd: temp, stdio: 'inherit' }
  execFileSync(
    'npm',
    ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', `./${archive}`],
    run,
  )
  execFileSync(process.execPath, ['smoke.mjs'], run)
  // Resolve both module formats against the installed tarball, outside the workspace.
  const fixtures = ['import.mts', 'require.cts']
  for (const file of fixtures) copyFileSync(join(source, 'test', file), join(temp, file))
  execFileSync(join(source, 'node_modules/.bin/tsc'), [
    '--noEmit', '--strict', '--module', 'NodeNext', '--target', 'ES2022', '--lib', 'ES2022',
    '--types', 'node', '--typeRoots', join(source, 'node_modules/@types'), ...fixtures,
  ], run)
  mkdirSync(output, { recursive: true })
  copyFileSync(join(temp, archive), join(output, archive))
  const digest = createHash('sha256')
    .update(readFileSync(join(output, archive)))
    .digest('hex')
  writeFileSync(join(output, `${archive}.sha256`), `${digest}  ${archive}\n`)
  console.log('Verified', join(output, archive), digest)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
