import { consumer } from './consumers.mjs'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const workspace = resolve('packages/bediz')
const require = createRequire(join(workspace, 'package.json'))
const ts = require('typescript/sync')
const { getCombinedModifierFlags } = require('typescript/ast')
const { SymbolFlags: flags, SignatureKind: kind, TypeFormatFlags: format } = ts

// Use the compiler's resolved symbols, including inherited members and re-exports.
function inventory(checker, file) {
  const all = checker.getExportsOfModule(checker.getSymbolAtLocation(file))
  const types = []
  const explicit = []
  const properties = {}
  const signatures = {}
  function record(key, type, callKind = kind.Call) {
    const list = checker.getSignaturesOfType(type, callKind)
    if (list.length) signatures[key] = list.map(s => checker.signatureToString(s, file, format.NoTruncation))
  }
  function members(owner, type) {
    properties[owner] = []
    for (const member of checker.getPropertiesOfType(type)) {
      if (member.name.startsWith('#') || member.name.startsWith('__@') || member.name === 'prototype') continue
      const decl = member.declarations[0]?.resolve()
      if (decl && getCombinedModifierFlags(decl) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) continue
      properties[owner].push(member.name)
      record(owner + '.' + member.name, checker.getTypeOfSymbol(member))
    }
    properties[owner].sort()
  }
  for (const entry of all) {
    const name = entry.name
    const symbol = entry.flags & flags.Alias ? checker.getAliasedSymbol(entry) : entry
    if (symbol.flags & flags.Type) {
      types.push(name)
      if (entry.declarations.some(d => getCombinedModifierFlags(d.resolve()) & ts.ModifierFlags.Export)) explicit.push(name)
      const type = checker.getDeclaredTypeOfSymbol(symbol)
      if (type.flags & ts.TypeFlags.Object) members(name, type)
    }
    if (symbol.flags & flags.Value) {
      const value = checker.getTypeOfSymbol(symbol)
      record(name, value)
      record('new ' + name, value, kind.Construct)
      if (name === 'GlobalFonts') members(name, value)
      else if (checker.getSignaturesOfType(value, kind.Construct).length) members('typeof ' + name, value)
    }
  }
  return { types: types.sort(), explicit: explicit.sort(), properties, signatures }
}

// A failure in the reference, fixture setup or compiler is an audit error,
// not a Bediz incompatibility. Use the compiler's line numbers to label cases.
function compile(api, options, declaration, prelude, checks) {
  const dir = mkdtempSync(resolve('out/compat-'))
  try {
    const code = [...prelude, ...checks.map(c => c.code)].join('\n')
    const inputs = ['@napi-rs/canvas', '@code-a-man/bediz'].map((name, index) => {
      const file = join(dir, index + '.mts')
      writeFileSync(file, code.replaceAll('LIBRARY', name))
      return file
    })
    const paths = {
      '@code-a-man/bediz': [declaration],
      '@code-a-man/bediz/node-canvas.js': [join(workspace, 'dist/node-canvas.d.cts')],
    }
    const p = api.createProgram(inputs, { ...options, paths })
    const issues = new Map()
    const diagnostics = [
      ...p.getProgramDiagnostics(), ...p.getGlobalDiagnostics(),
      ...p.getSyntacticDiagnostics(), ...p.getSemanticDiagnostics(),
    ]
    for (const diag of diagnostics) {
      const index = diag.startPosition?.line - prelude.length
      if (diag.fileName !== inputs[1] || !checks[index]) {
        throw new Error('Invalid audit fixture ' + (checks[index]?.code ?? 'setup') + ' TS' + diag.code + ' ' + diag.text)
      }
      // Use module names in diagnostics, including when node_modules is symlinked.
      const message = diag.text.split('\n')[0]
        .replace(/import\("[^"]*\/node_modules\/([^"]+)"\)/g, 'import("$1")')
        .replaceAll(resolve('.') + '/', '')
      issues.set(index, { code: diag.code, message })
    }
    return checks.map(({ code, ...test }, i) => ({ ...test, error: issues.get(i) ?? null }))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export function declarations() {
  const api = new ts.API({ cwd: workspace })
  try {
    const rootFiles = [resolve('node_modules/@napi-rs/canvas/index.d.ts'), join(workspace, 'dist/index.d.cts')]
    const compilerOptions = {
      target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext,
      strict: true, types: ['node'], skipLibCheck: false,
    }
    const snapshot = api.createSnapshot({ createPrograms: [{ rootFiles, compilerOptions }] })
    const { checker, program } = snapshot.getProjects()[0]
    const [reference, bediz] = rootFiles.map(f => inventory(checker, program.getSourceFile(f)))
    const { prelude, checks } = consumer(reference, bediz)
    const compiled = compile(api, compilerOptions, rootFiles[1], prelude, checks)
    const missingTypes = reference.explicit.filter(name => !bediz.types.includes(name))
    const missingImplicit = reference.types.filter(name => !reference.explicit.includes(name) && !bediz.types.includes(name))
    const missingMembers = []
    for (const key of Object.keys(reference.properties)) {
      const owner = key.replace(/^typeof /, '')
      if (missingTypes.includes(owner) || missingImplicit.includes(owner)) continue
      for (const name of reference.properties[key]) {
        if (!bediz.properties[key]?.includes(name)) missingMembers.push(key + '.' + name)
      }
    }
    return { compiler: require('typescript/package.json').version, reference, bediz, missingTypes, missingImplicit, missingMembers, compiled }
  } finally {
    api.close()
  }
}
