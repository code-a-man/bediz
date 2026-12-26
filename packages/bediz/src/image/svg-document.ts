import { color } from '../css/color.js'
import { job, render } from '../native/binding.js'
import { defaultFont, type FontStyle, getTextRenderer, type TextRenderer } from '../text/fonts.js'
import { factor } from '../text/spacing.js'
import { applyStyles } from './svg-style.js'

type Event = { tag: string; attrs: string[]; text: string; close: boolean }
export type Attrs = Record<string, string>
export const limit = 16 * 1024 * 1024
export const shapes = new Set(
  'svg g defs symbol use image clipPath mask filter feGaussianBlur feColorMatrix feOffset feFlood feBlend feComposite feComponentTransfer feFuncR feFuncG feFuncB feFuncA feMorphology feMerge feMergeNode feTurbulence pattern linearGradient radialGradient stop path rect circle ellipse line polyline polygon'.split(
    ' ',
  ),
)
const paint = new Set(
  'id transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linejoin stroke-linecap stroke-miterlimit stroke-dashoffset stroke-dasharray opacity color clip-path clip-rule mask mask-type filter flood-color flood-opacity color-interpolation-filters visibility overflow'.split(
    ' ',
  ),
)
const geometry = new Set(
  'x y x1 y1 x2 y2 cx cy rx ry r fx fy width height viewBox preserveAspectRatio d points gradientTransform gradientUnits spreadMethod offset stop-color stop-opacity clipPathUnits maskUnits maskContentUnits filterUnits primitiveUnits stdDeviation in in2 result type values mode operator k1 k2 k3 k4 slope intercept amplitude exponent tableValues radius baseFrequency numOctaves seed stitchTiles dx dy patternTransform patternUnits patternContentUnits href xlink:href'.split(
    ' ',
  ),
)

const position = new Set('x y x1 y1 x2 y2 cx cy rx ry r fx fy width height'.split(' '))

function attributes(fields: string[], root: boolean) {
  const a: Attrs = Object.create(null)
  const set = (key: string, value: string) => {
    if (position.has(key) && !value.includes('%')) {
      const n = length(value, defaultFont, 0)
      if (n !== undefined && !/(?:em|ex|ch|cap|ic)$/i.test(value)) value = String(root ? Math.round(n) : n)
      else if (root && (key === 'width' || key === 'height')) return
    }
    a[key] = value
  }
  for (let i = 0; i < fields.length; i += 2) {
    const key = fields[i],
      value = fields[i + 1]
    set(key, value)
    if (key === 'style')
      for (const rule of value.split(';')) {
        const j = rule.indexOf(':')
        if (j > 0) set(rule.slice(0, j).trim().toLowerCase(), rule.slice(j + 1).trim())
      }
  }
  if (!a.href && !a['xlink:href']) {
    for (const key of Object.keys(a)) {
      if (key.startsWith('xmlns:') && a[key] === 'http://www.w3.org/1999/xlink') {
        const href = a[`${key.slice(6)}:href`]
        if (href !== undefined) a['xlink:href'] ??= href
      }
    }
  }
  if (root && a.width && a.height) {
    if (
      a.viewBox
        ?.trim()
        .split(/[\s,]+/)
        .join(' ') === `0 0 ${a.width} ${a.height}`
    )
      delete a.viewBox
    return { width: a.width, height: a.height, ...a }
  }
  return a
}

// Rebuild passive SVG geometry. Never copy event handlers or external links.
export function open(tag: string, attrs: Attrs, text: boolean) {
  let result = `<${tag}`
  if (tag === 'svg')
    result += ' xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
  for (const [key, raw] of Object.entries(attrs)) {
    if (!paint.has(key) && (text || !geometry.has(key))) continue
    let value = raw
    if (/^(?:fill|stroke|color|stop-color|flood-color)$/.test(key) && /^\s*hsla?\(/i.test(value)) {
      const rgba = color(value)
      if (rgba !== undefined) value = `#${rgba.toString(16).padStart(8, '0')}`
    }
    if (key.endsWith('href') && !/^#[\w.:-]+$/.test(value)) {
      if (
        tag !== 'image' ||
        !/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/\s]+={0,2}$/i.test(value)
      )
        continue
    }
    if (/url\s*\(|\\/i.test(value) && !/^url\(#[\w.:-]+\)(?: [a-zA-Z0-9#]+)?$/.test(value)) continue
    const escaped = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
    result += ` ${key}="${escaped}"`
  }
  return `${result}>`
}

export type Element = { tag: string; attrs: Attrs; children: (Element | string)[] }
export const resources = new Set([
  'linearGradient',
  'radialGradient',
  'pattern',
  'clipPath',
  'mask',
  'filter',
])

export function svgMetadata(
  data: Buffer,
  w: number,
  h: number,
  format: 'svgSize' | 'svgEvents',
  mode: TextRenderer,
) {
  const commands = mode === 'system' ? [{ op: 'textRenderer', args: [], text: mode }] : []
  return render(job(w, h, commands, [data], format))
}

export function documentTree(data: Buffer) {
  const tokens: Event[] = JSON.parse(svgMetadata(data, 1, 1, 'svgEvents', getTextRenderer()).toString())
  const ids = new Map<string, Element>()
  const stack: Element[] = []
  const sheets: string[] = []
  let root: Element | undefined
  let hasUse = false
  for (const t of tokens) {
    if (t.close) stack.pop()
    else if (t.tag) {
      const el: Element = { tag: t.tag, attrs: attributes(t.attrs, !root), children: [] }
      root ??= el
      if (el.tag === 'use') hasUse = true
      stack.at(-1)?.children.push(el)
      if (el.attrs.id && !ids.has(el.attrs.id)) ids.set(el.attrs.id, el)
      stack.push(el)
    } else if (t.text && stack.length) {
      const parent = stack[stack.length - 1]
      if (parent.tag === 'style') sheets.push(t.text)
      else parent.children.push(t.text)
    }
  }
  if (!root) throw Error()
  if (sheets.length) applyStyles(root, sheets)
  // The rasterizer applies transforms on child elements. Preserve the
  // viewport on the root and place its transform outside each child.
  const transform = root.attrs.transform
  if (transform) {
    delete root.attrs.transform
    for (const child of root.children)
      if (typeof child !== 'string' && child.tag !== 'defs' && !resources.has(child.tag)) {
        const local = child.attrs.transform
        child.attrs = { transform, ...child.attrs }
        if (local) child.attrs.transform = `${transform} ${local}`
      }
  }
  if (root.attrs.display === 'none') root.children = []
  return { root, ids, hasUse }
}

// Collapse chains of same-type gradients without recursively walking the
// document. A local stop list replaces inherited stops as a unit.
export function gradient(target: Element, ids: Map<string, Element>, budget: { left: number }) {
  const attrs: Attrs = Object.create(null)
  const seen = new Set<Element>()
  let stops: Element[] = []
  let current: Element | undefined = target
  while (current && current.tag === target.tag && !seen.has(current)) {
    if (--budget.left < 0) throw RangeError()
    seen.add(current)
    for (const [key, value] of Object.entries(current.attrs)) {
      if (key !== 'href' && key !== 'xlink:href') attrs[key] ??= value
    }
    if (!stops.length)
      stops = current.children.filter((c): c is Element => typeof c !== 'string' && c.tag === 'stop')
    const href: string | undefined = current.attrs.href ?? current.attrs['xlink:href']
    current = href?.startsWith('#') ? ids.get(href.slice(1)) : undefined
  }
  return { tag: target.tag, attrs, children: stops }
}

export type PatternSize = { width?: string; height?: string }

export function positiveLength(value: string | undefined) {
  const n = length(value, defaultFont, 100)
  return n !== undefined && n > 0
}

// Resolve a pattern's inherited width and height across href chains and cycles
// iteratively in linear time per element.
export function resolvePattern(
  target: Element,
  ids: Map<string, Element>,
  cache: Map<Element, PatternSize>,
  budget: { left: number },
) {
  const known = cache.get(target)
  if (known) return known
  const path: Element[] = []
  const onPath = new Map<Element, number>()
  let current: Element | undefined = target
  let ringAt = -1
  let after: PatternSize = {}
  while (current && current.tag === 'pattern') {
    const cached = cache.get(current)
    if (cached) {
      after = cached
      break
    }
    const seenAt = onPath.get(current)
    if (seenAt !== undefined) {
      ringAt = seenAt
      break
    }
    if (--budget.left < 0) throw RangeError()
    onPath.set(current, path.length)
    path.push(current)
    if (current.attrs.width !== undefined && current.attrs.height !== undefined) break
    const href: string | undefined = current.attrs.href ?? current.attrs['xlink:href']
    const next: Element | undefined = href?.startsWith('#') ? ids.get(href.slice(1)) : undefined
    current = next?.tag === 'pattern' ? next : undefined
  }
  let tail = path.length
  if (ringAt >= 0) {
    tail = ringAt
    let width: string | undefined
    let height: string | undefined
    for (let pass = 0; pass < 2; pass++) {
      for (let j = path.length - 1; j >= ringAt; j--) {
        const a = path[j].attrs
        if (a.width !== undefined) width = a.width
        if (a.height !== undefined) height = a.height
        if (pass === 1) cache.set(path[j], { width, height })
      }
    }
    after = cache.get(path[ringAt]) ?? {}
  }
  for (let j = tail - 1; j >= 0; j--) {
    const a = path[j].attrs
    after = {
      width: a.width ?? after.width,
      height: a.height ?? after.height,
    }
    cache.set(path[j], after)
  }
  return cache.get(target) ?? {}
}

export const visitLimit = 262144

// Count repeated subtrees without materializing them. Only oversized documents
// need the conservative SVG conversion costs from napi-rs svg_doc/fallback.rs.
export function expansionGuard(root: Element, ids: Map<string, Element>) {
  const costs = new Map<Element, { visits: number; work: number; uses: boolean }>()
  function cost(el: Element, depth: number) {
    const known = costs.get(el)
    if (known) return known
    const result = { visits: 0, work: 0, uses: false }
    costs.set(el, result)
    const { tag, attrs: a } = el
    if (depth >= 256 || tag === 'defs' || a.display === 'none') return result
    let visits = 1,
      work = 1,
      uses = tag === 'use'
    const add = (child: Element) => {
      const n = cost(child, depth + 1)
      visits = Math.min(visitLimit + 1, visits + n.visits)
      work = Math.min(limit + 1, work + n.work)
      uses ||= n.uses
    }
    if (tag === 'use') {
      const href = a.href ?? a['xlink:href']
      const target = href?.startsWith('#') && ids.get(href.slice(1))
      if (target) add(target)
    } else {
      if (tag !== 'g' && tag !== 'svg') work += 32
      for (const value of Object.values(a)) work += Buffer.byteLength(value)
      if (tag === 'rect' && (a.rx || a.ry)) work += 16384
      const path = a.d ?? a.style
      if (tag === 'path' && path && /[Aa]/.test(path)) work += 1024 * Buffer.byteLength(path)
      for (const child of el.children) {
        if (typeof child === 'string') {
          if (tag === 'text' || tag === 'tspan' || tag === 'textPath') work += 1024 * Buffer.byteLength(child)
        } else if (!resources.has(child.tag) && child.tag !== 'symbol') add(child)
      }
    }
    // Dash counts and filter surfaces cannot be bounded by the XML length.
    if ((a.filter && a.filter !== 'none') || (a['stroke-dasharray'] && a['stroke-dasharray'] !== 'none'))
      work = limit + 1
    return Object.assign(result, { visits, work, uses })
  }
  if (cost(root, 0).visits <= visitLimit) return
  const blocked = new Set<Element>()
  for (const el of ids.values()) {
    if (el.tag !== 'clipPath') continue
    const n = cost(el, 0)
    // Combining clip outlines may revisit the whole accumulated shape.
    if (n.uses && n.work * n.visits > limit) blocked.add(el)
  }
  for (const [el, n] of costs)
    if (el.tag === 'use' && (n.visits > visitLimit || n.work > limit)) blocked.add(el)
  return blocked
}

export function length(value: string | undefined, font: FontStyle, reference: number) {
  const match = value?.trim().match(/^([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)([a-z]*|%)$/i)
  if (!match) return
  const scale = match[2] === '%' ? reference / 100 : factor(match[2].toLowerCase() || 'px', font, true)
  if (scale === undefined) return
  const n = Number(match[1]) * scale
  return Number.isFinite(n) ? n : undefined
}
