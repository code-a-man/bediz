import { Path2D } from '../canvas/path.js'
import { color } from '../css/color.js'
import { job, render } from '../native/binding.js'
import { defaultFont, type FontStyle, parseFont } from '../text/fonts.js'
import { measure } from '../text/measure.js'
import { fontRuns } from '../text/runs.js'
import {
  type Attrs,
  documentTree,
  type Element,
  expansionGuard,
  gradient,
  limit,
  open,
  type PatternSize,
  positiveLength,
  resolvePattern,
  resources,
  shapes,
  visitLimit,
} from './svg-document.js'
import { repairSvgMarkup, svgData } from './svg-input.js'
import { length } from './svg-style.js'
import type { Variables } from './svg-variables.js'

type Glyph = { x: number; d: string }
type Positioned = Glyph & { y: number; half: number; rotation?: number }
function style(a: Attrs, parent: Attrs) {
  const s = { ...parent }
  if (a['alignment-baseline']) s['alignment-baseline'] = a['alignment-baseline']
  else delete s['alignment-baseline']
  for (const key of [
    'font-size',
    'font-family',
    'font-stretch',
    'font-style',
    'font-weight',
    'letter-spacing',
    'word-spacing',
    'text-anchor',
    'dominant-baseline',
    'xml:space',
    'visibility',
    'fill',
    'stroke',
  ]) {
    if (a[key] && a[key] !== 'inherit') s[key] = a[key]
  }
  if (a['font-size']) {
    const size = Number(parent['font-size'])
    s['font-size'] = String(length(a['font-size'], { ...defaultFont, size }, size) ?? size)
  }
  return s
}

function fontFor(s: Attrs) {
  const font = parseFont(
    [s['font-style'], s['font-weight'], s['font-stretch'], `${s['font-size']}px`, s['font-family']]
      .filter(Boolean)
      .join(' '),
  )
  if (!font) throw Error('Invalid SVG font')
  return font
}

function baselineShift(name: string, font: FontStyle, runs: ReturnType<typeof fontRuns>) {
  if (name === 'middle') return (length('1ex', font, 0) ?? font.size / 2) / 2
  if (
    !runs.length ||
    !['central', 'text-before-edge', 'text-after-edge', 'hanging', 'ideographic'].includes(name)
  )
    return 0
  const { data, match } = runs[0]
  const metrics = measure(data, font.size, 'M', 0, 0, 0, 0, false, match)
  if (name === 'hanging') return metrics.hangingBaseline
  if (name === 'ideographic') return metrics.ideographicBaseline
  if (name === 'text-before-edge') return metrics.fontBoundingBoxAscent
  if (name === 'text-after-edge') return -metrics.fontBoundingBoxDescent
  return (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2
}

class TextLine {
  index = 0
  x = 0
  y = 0
  start = 0
  anchor = 'start'
  space = false
  chunk: Positioned[] = []
  coords: Record<string, number[]> = { x: [], y: [], dx: [], dy: [] }

  locate(attrs: Attrs, font: FontStyle, width: number, height: number) {
    for (const key of Object.keys(this.coords)) {
      if (!attrs[key]) continue
      const list = attrs[key].trim().split(/[\s,]+/)
      if (list.length > 65536) throw RangeError()
      for (const [i, item] of list.entries()) {
        const value = length(item, font, key.endsWith('x') ? width : height)
        if (value !== undefined) this.coords[key][this.index + i] = value
      }
    }
  }

  align() {
    const shift = (this.x - this.start) * (this.anchor === 'middle' ? 0.5 : this.anchor === 'end' ? 1 : 0)
    for (const glyph of this.chunk) glyph.x -= shift
    this.chunk = []
  }

  append(text: string, s: Attrs, out: (string | Positioned)[]) {
    if (s['xml:space'] !== 'preserve') {
      text = (this.space ? ' ' : '') + text
      text = text.replace(/[ \t\r\n]+/g, ' ')
      if (!this.index) text = text.replace(/^ /, '')
      this.space = text.endsWith(' ')
      if (this.space) text = text.slice(0, -1)
    } else {
      text = (this.space ? ' ' : '') + text.replace(/[\t\r\n]/g, ' ')
      this.space = false
    }
    if (!text || Number(s['font-size']) <= 0) return 0
    const font = fontFor(s)
    const args = [
      font.size,
      length(s['letter-spacing'], font, 0) ?? 0,
      length(s['word-spacing'], font, 0) ?? 0,
    ]
    const runs = fontRuns(font, text, false)
    const shift = baselineShift(s['alignment-baseline'] ?? s['dominant-baseline'], font, runs)
    let total = 0
    for (const run of runs) total += this.place(run.text, run.data, [...args, run.match.flags], s, out, shift)
    return total
  }

  place(text: string, data: Buffer, args: number[], s: Attrs, out: (string | Positioned)[], shift: number) {
    const bytes = render(job(1, 1, [{ op: 'svgRun', args, text }], [data], 'svgRun'))
    const run: { glyphs: Glyph[]; width: number } = JSON.parse(bytes.toString())
    let previous = 0
    for (let j = 0; j < run.glyphs.length; j++) {
      const glyph = run.glyphs[j]
      this.x += glyph.x - previous
      previous = glyph.x
      const i = this.index++
      const { x, y, dx, dy } = this.coords
      if (i === 0 || x[i] !== undefined || y[i] !== undefined) {
        this.align()
        this.x = x[i] ?? this.x
        this.y = y[i] ?? this.y
        this.start = this.x
        this.anchor = s['text-anchor']
      }
      this.x += dx[i] ?? 0
      this.y += dy[i] ?? 0
      if (!glyph.d || s.visibility === 'hidden' || s.visibility === 'collapse') continue
      const half = ((run.glyphs[j + 1]?.x ?? run.width) - glyph.x) / 2
      const placed = { x: this.x, y: this.y + shift, d: glyph.d, half }
      this.chunk.push(placed)
      out.push(placed)
    }
    this.x += run.width - previous
    return bytes.length
  }
}

function onPath(d: string, offset: string, font: FontStyle, output: (string | Positioned)[], from: number) {
  const args = [length(offset, font, 100) ?? 0, Number(offset.endsWith('%'))]
  const glyphs: Positioned[] = []
  for (let i = from; i < output.length; i++) {
    const p = output[i]
    if (typeof p === 'string') continue
    args.push(p.x, p.y, p.half)
    glyphs.push(p)
  }
  if (!glyphs.length) return
  const points: number[] = JSON.parse(
    render(job(1, 1, [{ op: 'svgPlace', args, text: d }], [], 'svgPlace')).toString(),
  )
  for (let i = 0; i < glyphs.length; i++) {
    const p = glyphs[i]
    p.x = points[i * 3]
    p.y = points[i * 3 + 1]
    p.rotation = points[i * 3 + 2]
    if (p.rotation === 360) p.d = ''
  }
}

function format(v: string | Positioned) {
  if (typeof v === 'string') return v
  if (!v.d && v.rotation !== undefined) return ''
  const angle = v.rotation ? ` rotate(${+v.rotation.toPrecision(8)})` : ''
  return `<path transform="translate(${+v.x.toPrecision(8)} ${+v.y.toPrecision(8)})${angle}" d="${v.d}"/>`
}

// References have already been expanded. Emit the painted path with
// absolute coordinates and omit presentation defaults inherited from SVG.
function pathAttributes(attrs: Attrs, parent: Attrs) {
  const { d, id: _id, ...a } = attrs
  if (!a.stroke && !parent.stroke) delete a['stroke-width']
  const fill = a.fill && color(a.fill)
  if (typeof fill === 'number' && (fill & 255) === 255)
    a.fill = `#${(fill >>> 8).toString(16).padStart(6, '0').toUpperCase()}`
  return { ...a, d: new Path2D(d).toSVGString() }
}

// A use element establishes a viewport for a symbol. Its viewBox transform
// is applied after the instance's own transform and x/y translation.
function instanceTransform(use: Attrs, target: Element, width: number, height: number) {
  const x = length(use.x, defaultFont, width) ?? 0
  const y = length(use.y, defaultFont, height) ?? 0
  const transforms = [use.transform, `translate(${x} ${y})`]
  let clip: Attrs | undefined
  if (target.tag === 'symbol') {
    const a = target.attrs
    const w = length(use.width ?? a.width, defaultFont, width) ?? width
    const h = length(use.height ?? a.height, defaultFont, height) ?? height
    if (w <= 0 || h <= 0) return
    const box = a.viewBox
      ?.trim()
      .split(/[\s,]+/)
      .map(Number)
    if (box?.length === 4 && box.every(Number.isFinite)) {
      const [left, top, bw, bh] = box
      if (bw <= 0 || bh <= 0) return
      const [align, fit] = (a.preserveAspectRatio || 'xMidYMid meet').trim().split(/\s+/)
      let sx = w / bw
      let sy = h / bh
      if (align !== 'none') sx = sy = fit === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy)
      const dx = (w - bw * sx) * (align.includes('xMax') ? 1 : align.includes('xMid') ? 0.5 : 0)
      const dy = (h - bh * sy) * (align.includes('YMax') ? 1 : align.includes('YMid') ? 0.5 : 0)
      if ((fit === 'slice' || a.overflow === 'hidden') && a.overflow !== 'visible') {
        clip = {
          x: String(left - dx / sx),
          y: String(top - dy / sy),
          width: String(w / sx),
          height: String(h / sy),
        }
      }
      transforms.push(`matrix(${sx} 0 0 ${sy} ${dx - left * sx} ${dy - top * sy})`)
    }
  }
  return { transform: transforms.filter(Boolean).join(' '), clip }
}

export function prepareSvg(data: Buffer, depth = 0) {
  if (data.length > limit) throw RangeError()
  data = repairSvgMarkup(data)
  if (
    data.includes('style') ||
    (data.includes('%') && data.includes('opacity')) ||
    (data.includes('stop-color') && /currentcolor/i.test(data.toString('latin1'))) ||
    (data.includes('(') &&
      /\b(?:var|calc|color-mix|hwb|(?:ok)?lab|(?:ok)?lch|color)\(|url\([^()]+\)\s+/i.test(
        data.toString('latin1'),
      )) ||
    data.includes('data:image/svg+xml') ||
    data.includes('<text') ||
    data.includes(':text') ||
    data.includes('hsl(') ||
    data.includes('hsla(') ||
    data.includes('HSL(') ||
    data.includes('HSLA(') ||
    (data.includes('<use') &&
      (data.includes('<radialGradient') || data.includes('<pattern') || data.includes('<image'))) ||
    data.includes('<symbol') ||
    data.includes(':symbol')
  )
    return convert(data, true, depth)
  return data
}

function convert(data: Buffer, raster = false, depth = 0) {
  // Prepare each embedded image once, before <use> expands references.
  // Match the native decoder's four-level inline SVG limit.
  const { root, ids, hasUse, instanceStyle } = documentTree(data, (uri) => {
    if (depth >= 4) return ''
    const child = svgData(uri)
    if (!child) return ''
    try {
      return `data:image/svg+xml;base64,${prepareSvg(child, depth + 1).toString('base64')}`
    } catch {
      return ''
    }
  })
  const blocked = hasUse ? expansionGuard(root, ids) : undefined
  const base = { 'font-family': 'serif', 'font-size': '16' }
  const out: (string | Positioned)[] = []
  const required = new Set<string>()
  let clipIndex = 0
  const gradientBudget = { left: visitLimit }
  const patternBudget = { left: visitLimit }
  const patternCache = new Map<Element, PatternSize>()
  const visiting = new Set<Element>()
  const empty = new Map<Element, Variables | undefined>()
  const view = root.attrs.viewBox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  const width = view?.[2] || length(root.attrs.width, defaultFont, 300) || 300
  const height = view?.[3] || length(root.attrs.height, defaultFont, 150) || 150
  let visits = 0,
    bytes = 0
  const visit = (el: Element, parent: Attrs, line?: TextLine, scope?: Variables) => {
    if (++visits > visitLimit || visiting.size >= 256) throw RangeError()
    if (visiting.has(el) || (empty.has(el) && empty.get(el) === scope) || blocked?.has(el)) return
    const tag = el.tag
    const copy = scope !== undefined
    const { attrs, variables } = instanceStyle(el, scope)
    let a = attrs
    const text = tag === 'text' || tag === 'tspan' || tag === 'textPath'
    let baseline: string | undefined
    if (tag === 'textPath') {
      const href = a.href ?? a['xlink:href']
      const path = href?.startsWith('#') ? ids.get(href.slice(1)) : undefined
      if (!line || path?.tag !== 'path' || !path.attrs.d || path.attrs.d.length > 1048576) return
      baseline = path.attrs.d
    }
    if ((!text && !shapes.has(tag)) || (a.display === 'none' && el !== root) || tag === 'defs') return
    if (copy && a.id) {
      a = { ...a }
      delete a.id
    }
    for (const key of ['fill', 'stroke', 'clip-path', 'mask', 'filter']) {
      const ref = a[key]?.trim().match(/^url\(\s*(["']?)#([\w.:-]+)\1\s*\)(?:\s+(.+))?$/i)
      if (!ref) continue
      const [, , id, fallback] = ref
      const url = `url(#${id})`
      if (a[key] !== url) a = { ...a, [key]: url }
      const target = ids.get(id)
      if (key === 'clip-path' && target && blocked?.has(target)) return
      if (key === 'clip-path' || key === 'mask' || key === 'filter') {
        if (target?.tag === (key === 'clip-path' ? 'clipPath' : key)) required.add(id)
        else {
          a = { ...a }
          delete a[key]
        }
        continue
      }
      if (raster && target?.tag === 'pattern') {
        required.add(id)
        continue
      }
      if (target?.tag === 'pattern') {
        const size = resolvePattern(target, ids, patternCache, patternBudget)
        if (positiveLength(size.width) && positiveLength(size.height)) {
          if (
            key === 'fill' &&
            (!parent.fill || parent.fill === 'black' || parent.fill === '#000' || parent.fill === '#000000')
          ) {
            a = { ...a }
            delete a.fill
          } else a = { ...a, [key]: 'black' }
        } else a = { ...a, [key]: fallback ?? 'none' }
        continue
      }
      const valid = target?.tag === 'linearGradient' || target?.tag === 'radialGradient'
      if (valid) required.add(id)
      else a = { ...a, [key]: fallback ?? 'none' }
    }
    const s = style(a, parent)
    if (tag === 'text' || baseline) line = new TextLine()
    if (text) line?.locate(a, fontFor(s), width, height)
    const under = out.length
    visiting.add(el)
    if (tag === 'use') {
      const href = a.href ?? a['xlink:href']
      const target = href?.startsWith('#') ? ids.get(href.slice(1)) : undefined
      const instance = target && instanceTransform(a, target, width, height)
      if (target && instance) {
        out.push(open('g', { ...a, transform: instance.transform }, true))
        if (instance.clip) {
          let id: string
          do {
            id = `symbolClip${clipIndex++}`
          } while (ids.has(id))
          ids.set(id, {
            tag: 'clipPath',
            attrs: { id },
            children: [{ tag: 'rect', attrs: instance.clip, children: [] }],
          })
          required.add(id)
          out.push(`<g clip-path="url(#${id})">`)
        }
        const start = out.length
        visit(target, s, line, variables)
        if (out.length === start) out.length = under
        else {
          if (instance.clip) out.push('</g>')
          out.push('</g>')
        }
      }
    } else {
      const name = text || (copy && tag === 'symbol') ? 'g' : tag
      if (!raster && tag === 'path' && a.d) a = pathAttributes(a, parent)
      if (text && a.fill && color(a.fill) === 255 && (!parent.fill || color(parent.fill) === 255)) {
        a = { ...a }
        delete a.fill
      }
      const header = open(name, a, text)
      out.push(header)
      for (const child of el.children) {
        if (typeof child === 'string') {
          if (line) bytes += line.append(child, s, out)
        } else if (!resources.has(child.tag) && child.tag !== 'symbol') visit(child, s, line, variables)
        if (bytes > limit) throw RangeError()
      }
      if (tag === 'text' && line?.space && line.chunk.length) {
        // The final collapsed space has an origin and no visible outline.
        out.push({ x: line.x, y: line.y, d: '', half: 0 })
      }
      if (tag === 'text' || baseline) line?.align()
      if (baseline) onPath(baseline, a.startOffset?.trim() ?? '0', fontFor(s), out, under)
      if (out.length === under + 1) {
        if (name === 'g') out.pop()
        else out[under] = `${header.slice(0, -1)}/>`
      } else if (text && header === '<g>') out.splice(under, 1)
      else out.push(`</${name}>`)
    }
    visiting.delete(el)
    if (out.length === under && !text && !line) empty.set(el, scope)
    else if (out.length > under) bytes += (out[under] as string).length
  }
  visit(root, base)
  if (required.size && out.length > 1) {
    const end = out.pop()
    out.push('<defs>')
    for (const id of required) {
      const target = ids.get(id)
      if (!target || !resources.has(target.tag) || (!raster && target.tag === 'pattern')) continue
      const resolved = target.tag.endsWith('Gradient') ? gradient(target, ids, gradientBudget) : target
      const href = resolved.attrs.href ?? resolved.attrs['xlink:href']
      if (href?.startsWith('#')) required.add(href.slice(1))
      visit(resolved, base)
    }
    out.push('</defs>', end as string)
  }
  const lines = ['<?xml version="1.0" encoding="utf-8" ?>']
  for (const item of out) {
    const element = format(item)
    if (element) lines.push(element.startsWith('<svg') || element === '</svg>' ? element : `\t${element}`)
  }
  const svg = Buffer.from(`${lines.join('\n')}\n`)
  if (svg.length > limit) throw RangeError()
  return svg
}

export function convertSVGTextToPath(svg: Buffer | string): Buffer {
  if (typeof svg !== 'string' && !Buffer.isBuffer(svg)) throw TypeError('Expected an SVG string or Buffer')
  try {
    if (svg.length > limit) throw RangeError()
    return convert(repairSvgMarkup(typeof svg === 'string' ? Buffer.from(svg) : svg))
  } catch {
    throw Error('Convert svg text to path failed')
  }
}
