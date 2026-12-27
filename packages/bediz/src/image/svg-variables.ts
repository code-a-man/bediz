import type { Attrs } from './svg-document.js'

export type Variables = Record<string, string | undefined>

// Custom properties inherit their computed values. Resolve a scope once, so
// a child's override cannot change a reference inside an inherited value.
export function resolveVariables(attrs: Attrs, parent: Variables, budget: { left: number }): Variables {
  const keys = Object.keys(attrs)
  const names = keys.filter((key) => key.startsWith('--'))
  const scope: Variables = names.length ? Object.create(parent) : parent
  const stack: string[] = []
  const cycles = new Set<string>()

  function lookup(name: string, depth: number): string | undefined {
    if (!Object.hasOwn(attrs, name) || Object.hasOwn(scope, name)) return scope[name]
    const index = stack.indexOf(name)
    if (index >= 0) {
      for (let i = index; i < stack.length; i++) cycles.add(stack[i])
      return
    }
    stack.push(name)
    const value = attrs[name]
    // Fallbacks participate in the dependency graph even when the primary
    // property exists. Walk references without expanding unused branches.
    if (depth < 64 && value.includes(',')) {
      for (const ref of value.matchAll(/\bvar\(\s*(--[\w-]+)/gi)) lookup(ref[1], depth + 1)
    }
    const result = /^(inherit|unset)$/i.test(value)
      ? parent[name]
      : /^initial$/i.test(value)
        ? undefined
        : expand(value, depth)
    stack.pop()
    scope[name] = cycles.has(name) ? undefined : result
    return scope[name]
  }

  function expand(value: string, depth: number): string | undefined {
    if (depth > 64) return
    budget.left -= value.length
    if (budget.left < 0) throw RangeError()
    const call = /\bvar\(/gi
    let result = ''
    let offset = 0
    for (let match = call.exec(value); match; match = call.exec(value)) {
      const start = call.lastIndex
      let end = start
      let comma = -1
      let nesting = 1
      for (; end < value.length; end++) {
        const ch = value[end]
        if (ch === '(') nesting++
        if (ch === ')' && --nesting === 0) break
        if (ch === ',' && nesting === 1 && comma < 0) comma = end
      }
      if (nesting) return
      const name = value.slice(start, comma < 0 ? end : comma).trim()
      if (!/^--[\w-]+$/.test(name)) return
      let replacement = lookup(name, depth + 1)
      if (replacement === undefined && comma >= 0)
        replacement = expand(value.slice(comma + 1, end).trim(), depth + 1)
      if (replacement === undefined) return
      budget.left -= replacement.length
      if (budget.left < 0) throw RangeError()
      result += value.slice(offset, match.index) + replacement
      offset = call.lastIndex = end + 1
    }
    return result + value.slice(offset)
  }

  for (const name of names) lookup(name, 0)
  for (const key of keys) {
    if (key.startsWith('--')) delete attrs[key]
    else if (key !== 'style' && key !== 'id' && !key.endsWith('href') && /\bvar\(/i.test(attrs[key])) {
      const value = expand(attrs[key], 0)
      if (value === undefined) delete attrs[key]
      else attrs[key] = value
    }
  }
  return scope
}
