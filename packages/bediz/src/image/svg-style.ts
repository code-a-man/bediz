import type { Attrs, Element } from './svg-document.js'

type Selector = { tag?: string; id?: string; classes: string[]; direct: boolean }
type Rule = { selectors: Selector[]; priority: number; declarations: Attrs }

function declarations(body: string) {
  const values: Attrs = Object.create(null)
  for (const entry of body.split(';')) {
    const colon = entry.indexOf(':')
    if (colon <= 0) continue
    const key = entry.slice(0, colon).trim().toLowerCase()
    const value = entry.slice(colon + 1).trim()
    if (values[key] && /!important$/i.test(values[key]) && !/!important$/i.test(value)) continue
    if (
      value &&
      /^(?:fill|stroke|font|stop|flood|clip|mask|text|letter|word|color|opacity|visibility|display|filter|transform)(?:-[a-z]+)*$/.test(
        key,
      )
    )
      values[key] = value
  }
  return values
}

// SVG icons commonly use a small embedded stylesheet. Resolve presentation
// rules only. External stylesheets, pseudo-classes and scripts are inert.
function parse(selector: string, values: Attrs): Rule | undefined {
  const selectors: Selector[] = []
  let priority = 0
  let direct = false
  for (const token of selector.trim().replaceAll('>', ' > ').split(/\s+/)) {
    if (token === '>') {
      if (!selectors.length || direct) return
      direct = true
      continue
    }
    if (!/^(?:\*|[a-zA-Z_][\w-]*)?(?:[.#][\w-]+)*$/.test(token) || !token || selectors.length >= 32) return
    const part: Selector = { classes: [], direct }
    for (const name of token.match(/[.#]?[\w-]+/g) ?? []) {
      if (name.startsWith('.')) {
        part.classes.push(name.slice(1))
        priority += 256
      } else if (name.startsWith('#')) {
        part.id = name.slice(1)
        priority += 65536
      } else {
        part.tag = name
        priority++
      }
    }
    selectors.push(part)
    direct = false
  }
  if (selectors.length && !direct) return { selectors, priority, declarations: values }
}

export function applyStyles(root: Element, sheets: string[]) {
  const rules: Rule[] = []
  let budget = 2_000_000
  for (const sheet of sheets) {
    for (const block of sheet.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '').split('}')) {
      const brace = block.indexOf('{')
      if (brace < 0) continue
      const values = declarations(block.slice(brace + 1))
      for (const selector of block.slice(0, brace).split(',')) {
        if (selector.length > 1024) continue
        if (rules.length >= 16384) throw RangeError()
        const rule = parse(selector, values)
        if (rule) rules.push(rule)
      }
    }
  }
  if (!rules.length) return
  rules.sort((a, b) => a.priority - b.priority)
  const ancestors: { tag: string; id?: string; classes: Set<string> }[] = []
  function matches(parts: Selector[]) {
    let level = ancestors.length - 1
    let direct = true
    for (let index = parts.length - 1; index >= 0; index--) {
      const part = parts[index]
      for (;;) {
        if (--budget < 0) throw RangeError()
        const node = ancestors[level--]
        if (!node) return false
        if (
          (!part.tag || part.tag === node.tag) &&
          (!part.id || part.id === node.id) &&
          part.classes.every((name) => node.classes.has(name))
        )
          break
        if (direct) return false
      }
      direct = part.direct
    }
    return true
  }
  function visit(el: Element) {
    const a = el.attrs
    ancestors.push({ tag: el.tag, id: a.id, classes: new Set(a.class?.split(/\s+/)) })
    const important = new Set<string>()
    const apply = (values: Attrs) => {
      for (const [key, value] of Object.entries(values)) {
        if (--budget < 0) throw RangeError()
        if (/!important$/i.test(value)) important.add(key)
        else if (important.has(key)) continue
        a[key] = value.replace(/\s*!important$/i, '')
      }
    }
    for (const rule of rules) if (matches(rule.selectors)) apply(rule.declarations)
    if (a.style) apply(declarations(a.style))
    for (const child of el.children) if (typeof child !== 'string') visit(child)
    ancestors.pop()
  }
  visit(root)
}
