// Assemble the release from the native builds while keeping the workspace private.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { nativePackages, nativeTarget } from './bediz/src/native/target.ts'

const root = resolve(import.meta.dirname, '..')
const source = join(root, 'packages/bediz')
const local = process.argv.includes('--local')
const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
const host = nativeTarget()
const targets = local ? [host] : Object.keys(nativePackages)
const output = local ? join(root, '.build/package-check', host) : join(root, 'out/npm', manifest.version)
const sourceUrl = `https://github.com/code-a-man/bediz/tree/v${manifest.version}`
const archives = []
const toolchain = process.env.BEDIZ_BLOOD_DIR ?? join(homedir(), '.blood/toolchains/v0.0.22')
const temp = mkdtempSync(join(tmpdir(), 'bediz-pack-'))
const stage = join(temp, 'main')

function matchesTarget(bytes, platform) {
  const [os, arch, libc] = platform.split('-')
  const arm = arch === 'arm64'
  if (os === 'darwin') {
    return bytes.readUInt32LE() === 0xfeedfacf && bytes.readUInt32LE(4) === (arm ? 0x0100000c : 0x01000007)
  }
  if (os === 'win32') {
    const pe = bytes.readUInt32LE(0x3c)
    return bytes.readUInt16LE() === 0x5a4d && bytes.readUInt32LE(pe) === 0x4550 &&
      bytes.readUInt16LE(pe + 4) === 0x8664
  }
  return bytes.readUInt32LE() === 0x464c457f && bytes[4] === 2 &&
    bytes.readUInt16LE(18) === (arm ? 183 : 62) &&
    bytes.includes(libc === 'musl' ? 'libc.musl-' : 'libc.so.6')
}

function platformFields(target) {
  const [os, cpu, libc] = target.split('-')
  return { os: [os], cpu: [cpu], ...(os === 'linux' ? { libc: [libc || 'glibc'] } : {}) }
}

function copy(dir, from, file, to = file) {
  mkdirSync(dirname(join(dir, to)), { recursive: true })
  copyFileSync(join(from, file), join(dir, to))
}

function pack(dir, pkg) {
  copy(dir, root, 'LICENSE')
  const notice = readFileSync(join(root, 'NOTICE'), 'utf8')
  writeFileSync(join(dir, 'NOTICE'), notice + `\nSource for Bediz ${pkg.version}: ${sourceUrl}\n`)
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  const archive = execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', temp], {
    cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  }).trim()
  archives.push(archive)
  return archive
}

function packNative(target) {
  const file = `bediz.${target}.node`
  const header = readFileSync(join(source, 'dist', file))
  if (!matchesTarget(header, target) || !header.includes('napi_register_module_v1')) {
    throw new Error(`Unexpected native target for ${file}`)
  }
  const dir = local ? stage : join(temp, target)
  copy(dir, source, `dist/${file}`, local ? `dist/${file}` : file)
  for (const name of ['atan.LICENSE', 'libaom.LICENSE', 'libavif.LICENSE']) {
    copy(dir, source, `vendor/${name}`)
  }
  for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'UNICODE-LICENSE.txt']) {
    copy(dir, toolchain, name, `vendor/blood/${name}`)
  }
  if (target.startsWith('linux-')) copy(dir, source, 'vendor/harfbuzz.LICENSE')
  if (local) return

  const { version, license, engines, repository, homepage, bugs, publishConfig } = manifest
  const name = nativePackages[target]
  const readme = [
    `# ${name}`,
    `Native module for ${target}. Run \`npm install ${manifest.name}\` to select the matching build automatically.`,
    ...(target.startsWith('linux-x64') ? ['Requires an x86-64-v3 CPU, including inside virtual machines.'] : []),
    `[Source code](${sourceUrl}) · [Build instructions](${sourceUrl}/docs/build.md)`,
  ]
  writeFileSync(join(dir, 'README.md'), readme.join('\n\n') + '\n')
  return pack(dir, {
    name, version, description: `Bediz native module for ${target}`, license, engines,
    ...platformFields(target), main: file, repository, homepage, bugs, publishConfig,
  })
}

try {
  for (const key of ['scripts', 'devDependencies', 'files']) delete manifest[key]
  if (local) {
    delete manifest.publishConfig
    Object.assign(manifest, platformFields(host))
  } else {
    delete manifest.private
    manifest.optionalDependencies = Object.fromEntries(
      targets.map(target => [nativePackages[target], manifest.version]),
    )
  }
  copy(stage, source, 'README.md')
  for (const file of ['LICENSE', 'color-name.LICENSE', 'geometry.LICENSE', 'geometry.cjs', 'geometry.d.cts']) {
    copy(stage, source, `vendor/${file}`)
  }
  // A release always regenerates the bundles. Local checks use the existing host build.
  const build = local ? join(source, 'dist') : join(temp, 'build')
  if (!local) {
    execFileSync(join(source, 'node_modules/.bin/tsdown'), ['--out-dir', build], {
      cwd: source, stdio: 'inherit',
    })
  }
  for (const file of ['index.cjs', 'core.cjs', 'node-canvas.cjs', 'binding.cjs', 'worker.cjs',
    'index.d.cts', 'core.d.cts', 'node-canvas.d.cts']) {
    copy(stage, build, file, `dist/${file}`)
  }
  // Install the exact host tarball offline before registry publication.
  const install = []
  for (const target of targets) {
    const archive = packNative(target)
    if (target === host && archive) install.push(archive)
  }
  install.push(pack(stage, manifest))
  writeFileSync(join(temp, 'package.json'), '{"private":true}')
  copyFileSync(join(import.meta.dirname, 'smoke.mjs'), join(temp, 'smoke.mjs'))
  const run = { cwd: temp, stdio: 'inherit' }
  execFileSync(
    'npm',
    ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...install.map(file => './' + file)],
    run,
  )
  execFileSync(process.execPath, local ? ['smoke.mjs', '--local'] : ['smoke.mjs'], run)
  // Resolve both module formats against the installed tarball, outside the workspace.
  const fixtures = ['import.mts', 'require.cts']
  for (const file of fixtures) copyFileSync(join(source, 'test', file), join(temp, file))
  execFileSync(join(source, 'node_modules/.bin/tsc'), [
    '--noEmit', '--strict', '--module', 'NodeNext', '--target', 'ES2022', '--lib', 'ES2022',
    '--types', 'node', '--typeRoots', join(source, 'node_modules/@types'), ...fixtures,
  ], run)
  mkdirSync(output, { recursive: true })
  for (const archive of archives) {
    copyFileSync(join(temp, archive), join(output, archive))
    const digest = createHash('sha256')
      .update(readFileSync(join(output, archive)))
      .digest('hex')
    writeFileSync(join(output, `${archive}.sha256`), `${digest}  ${archive}\n`)
    console.log('Verified', join(output, archive), digest)
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
