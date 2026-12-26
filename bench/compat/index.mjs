import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { behavior } from './behavior.mjs'
import { declarations } from './declarations.mjs'
import { compareSurface, surface } from './surface.mjs'

const require = createRequire(import.meta.url)
const reference = await import('@napi-rs/canvas')
const bediz = await import('bediz')
const runtime = {
  reference: surface(reference, await import('@napi-rs/canvas/node-canvas.js')),
  bediz: surface(bediz, await import('bediz/node-canvas.js')),
}
runtime.differences = compareSurface(runtime.reference, runtime.bediz)
const probes = await behavior(reference.default, bediz.default)
probes.push(...await behavior(require('@napi-rs/canvas/node-canvas'), require('bediz/node-canvas'), true))
mkdirSync('out', { recursive: true })
const types = declarations()
const environment = {
  reference: require('@napi-rs/canvas/package.json').version,
  bediz: 'local build',
  node: process.version,
  platform: process.platform,
  arch: process.arch,
}
const output = 'out/compatibility.json'
writeFileSync(output, JSON.stringify({ environment, runtime, types, probes }, null, 2) + '\n')

console.log('Bediz local build vs @napi-rs/canvas ' + environment.reference)
for (const [group, entries] of Object.entries(runtime.reference)) {
  const missing = runtime.differences.filter(d => d.group === group).map(d => d.key)
  if (missing.length) console.log(group, missing.length + '/' + Object.keys(entries).length, 'different', missing.join(', '))
}
console.log('Missing explicit types', types.missingTypes.length + '/' + types.reference.explicit.length, types.missingTypes.join(', '))
console.log('Missing implicit types', types.missingImplicit.length)
console.log('Missing members', types.missingMembers.length, types.missingMembers.join(', '))
const signatures = types.compiled.filter(t => t.signature)
const examples = types.compiled.filter(t => t.example)
const adapter = types.compiled.filter(t => t.adapter)
const zeroArgs = probes.filter(t => t.name.startsWith('noArgs.'))
const others = probes.filter(t => !t.name.startsWith('noArgs.'))
for (const [label, cases] of Object.entries({ signatures, examples, adapter, zeroArgs, others })) {
  console.log(label, cases.filter(t => t.error || t.match === false).length + '/' + cases.length, 'different')
}
console.log('Report', output)
if (process.argv.includes('--strict') && (runtime.differences.length || types.missingTypes.length ||
    types.missingImplicit.length || types.missingMembers.length || types.compiled.some(t => t.error) || probes.some(t => !t.match))) {
  process.exitCode = 1
}
