import { calculation } from '../css/math.js'
import { defaultFont, type FontStyle, parseFont } from '../text/fonts.js'
import { factor } from '../text/spacing.js'
import type { Attrs, Element } from './svg-document.js'
import { resolveVariables, type Variables } from './svg-variables.js'

type Selector = {
  attributes: [string, string | undefined][]
  root: boolean
  tag?: string
  id?: string
  classes: string[]
  direct: boolean
}
type Rule = { selectors: Selector[]; priority: number; declarations: Attrs }

const position = new Set('x y x1 y1 x2 y2 cx cy rx ry r fx fy fr width height'.split(' '))

export function length(value: string | undefined, font: FontStyle, reference: number) {
  if (value?.includes('(')) {
    const result = calculation(value.trim().toLowerCase(), (token) => {
      const n = length(token, font, reference)
      if (n !== undefined) return { n, type: /[a-z%]$/.test(token) ? 'length' : 'number' }
    })
    return result && (result.type === 'length' || result.type === 'number') && Number.isFinite(result.n)
      ? result.n
      : undefined
  }
  const match = value?.trim().match(/^([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)([a-z]*|%)$/i)
  if (!match) return
  const scale = match[2] === '%' ? reference / 100 : factor(match[2].toLowerCase() || 'px', font, true)
  if (scale === undefined) return
  const n = Number(match[1]) * scale
  return Number.isFinite(n) ? n : undefined
}

type Viewport = { width: number; height: number }

function viewport(a: Attrs, parent: Viewport): Viewport {
  const box = a.viewBox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  if (box?.length === 4 && box[2] > 0 && box[3] > 0) return { width: box[2], height: box[3] }
  return {
    width: length(a.width, defaultFont, parent.width) ?? parent.width,
    height: length(a.height, defaultFont, parent.height) ?? parent.height,
  }
}

// Normalize lengths only after var() substitution and inline overrides.
function normalizeStyle(a: Attrs, root: boolean, view: Viewport) {
  if (a.font) {
    const font = parseFont(a.font.replace(/(\d[a-z]+)\s*\/\s*[^\s]+\s+/i, '$1 '))
    if (font) {
      a['font-size'] ??= `${font.size}px`
      a['font-family'] ??= font.names.join(', ')
      a['font-weight'] ??= String(font.weight)
      a['font-style'] ??= font.angle ? 'italic' : 'normal'
      a['font-stretch'] ??= font.stretch
    }
  }
  if (a.transform?.includes('(')) {
    a.transform = a.transform.replace(/\b(translate|rotate)\(([^()]*)\)/gi, (_, fn: string, args: string) => {
      const unit = fn.toLowerCase() === 'rotate' ? /deg\b/gi : /px\b/gi
      return `${fn}(${args.replace(unit, '')})`
    })
  }
  for (const key of Object.keys(a)) {
    const value = a[key]
    if (/^(?:(?:stop|flood|stroke|fill)-)?opacity$/.test(key) && value.endsWith('%')) {
      const percent = Number(value.slice(0, -1))
      if (Number.isFinite(percent)) a[key] = String(Math.min(1, Math.max(0, percent / 100)))
    }
    if (!position.has(key)) continue
    // Leave simple percentages to the native viewport at draw time.
    if (value.includes('%') && !value.includes('(')) continue
    const base =
      key === 'r' || key === 'fr'
        ? Math.hypot(view.width, view.height) / Math.SQRT2
        : key.includes('y') || key === 'height'
          ? view.height
          : view.width
    const n = length(value, defaultFont, base)
    if (n !== undefined && !/(?:em|ex|ch|cap|ic)$/i.test(value)) a[key] = String(root ? Math.round(n) : n)
    else if (root && (key === 'width' || key === 'height')) delete a[key]
  }
}

function declarations(body: string) {
  const values: Attrs = Object.create(null)
  for (const entry of body.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ').split(';')) {
    const colon = entry.indexOf(':')
    if (colon <= 0) continue
    const name = entry.slice(0, colon).trim()
    let key = name.startsWith('--') ? name : name.toLowerCase()
    if (key === 'background') key = 'background-color'
    const value = entry
      .slice(colon + 1)
      .trim()
      .replace(/!\s+important$/i, '!important')
    if (values[key] && /!important$/i.test(values[key]) && !/!important$/i.test(value)) continue
    if (
      value &&
      (/^--[\w-]+$/.test(key) ||
        key === 'background-color' ||
        key === 'dominant-baseline' ||
        key === 'alignment-baseline' ||
        position.has(key) ||
        /^(?:fill|stroke|font|stop|flood|clip|mask|text|letter|word|color|opacity|visibility|overflow|display|filter|transform)(?:-[a-z]+)*$/.test(
          key,
        ))
    )
      values[key] = value
  }
  return values
}

// SVG icons commonly use a small embedded stylesheet. Resolve presentation
// rules only. External stylesheets, scripts and dynamic pseudo-classes are inert.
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
    const attributes: Selector['attributes'] = []
    const plain = token.replace(/\[([\w-]+)(?:=(['"]?)([\w.-]+)\2)?\]/g, (_, key, _quote, value) => {
      attributes.push([key, value])
      priority += 256
      return ''
    })
    const root = /:root(?=[.#]|$)/i.test(plain)
    const simple = (root ? plain.replace(/:root(?=[.#]|$)/i, '') : plain) || (token ? '*' : '')
    if (root) priority += 256
    if (!/^(?:\*|[a-zA-Z_][\w-]*)?(?:[.#][\w-]+)*$/.test(simple) || !simple || selectors.length >= 32) return
    const part: Selector = { classes: [], direct, root, attributes }
    for (const name of simple.match(/[.#]?[\w-]+/g) ?? []) {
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

export function applyStyles(root: Element, sheets: string[], hasUse: boolean) {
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
  const expansion = { left: 16 * 1024 * 1024 }
  rules.sort((a, b) => a.priority - b.priority)
  const usesAttributes = rules.some((rule) => rule.selectors.some((part) => part.attributes.length))
  const ancestors: { tag: string; attrs: Attrs; classes: Set<string> }[] = []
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
          (!part.root || level === -1) &&
          (!part.tag || part.tag === node.tag) &&
          (!part.id || part.id === node.attrs.id) &&
          part.attributes.every(
            ([key, value]) =>
              Object.hasOwn(node.attrs, key) && (value === undefined || node.attrs[key] === value),
          ) &&
          part.classes.every((name) => node.classes.has(name))
        )
          break
        if (direct) return false
      }
      direct = part.direct
    }
    return true
  }
  const raw = new WeakMap<Element, { attrs: Attrs; view: Viewport }>()
  const scopes = new WeakMap<Element, Variables>()
  function visit(el: Element, inherited: Variables, parentColor: string, view: Viewport) {
    const a = el.attrs
    ancestors.push({
      tag: el.tag,
      attrs: usesAttributes ? { ...a } : a,
      classes: new Set(a.class?.split(/\s+/)),
    })
    const important = new Set<string>()
    const apply = (values: Attrs) => {
      for (const [key, value] of Object.entries(values)) {
        if (--budget < 0) throw RangeError()
        const force = /!important$/i.test(value)
        if (force) important.add(key)
        else if (important.has(key)) continue
        if (key === 'font') {
          for (const field of ['font-size', 'font-weight', 'font-style', 'font-family', 'font-stretch']) {
            if (force || !important.has(field)) delete a[field]
            if (force) important.add(field)
          }
        }
        a[key] = value.replace(/\s*!important$/i, '')
      }
    }
    for (const rule of rules) if (matches(rule.selectors)) apply(rule.declarations)
    if (a.style) apply(declarations(a.style))
    if (hasUse && Object.keys(a).some((key) => key.startsWith('--') || /\bvar\(/i.test(a[key])))
      raw.set(el, { attrs: { ...a }, view })
    const variables = resolveVariables(a, inherited, expansion)
    if (el.tag === 'use') scopes.set(el, variables)
    normalizeStyle(a, el === root, view)
    const childView = el.tag === 'svg' || el.tag === 'symbol' ? viewport(a, view) : view
    // Definitions are emitted outside their original ancestor chain.
    const ink = !a.color || /^(currentcolor|inherit|unset)$/i.test(a.color) ? parentColor : a.color
    for (const key of ['stop-color', 'flood-color']) if (/^currentcolor$/i.test(a[key])) a[key] = ink
    for (const child of el.children) if (typeof child !== 'string') visit(child, variables, ink, childView)
    ancestors.pop()
  }
  visit(root, Object.create(null), 'black', { width: 300, height: 150 })

  // The shadow tree inherits variables from <use>, not from <defs>.
  return (el: Element, inherited?: Variables) => {
    const original = inherited && raw.get(el)
    if (!original) return { attrs: el.attrs, variables: inherited ?? scopes.get(el) }
    const attrs = { ...original.attrs }
    const variables = resolveVariables(attrs, inherited, expansion)
    normalizeStyle(attrs, false, original.view)
    return { attrs, variables }
  }
}
