import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { CanvasRenderingContext2D as Context } from '../canvas/context.js'
import { frame } from '../canvas/frame.js'
import { Image } from '../image/assets.js'
import { svgData } from '../image/svg-input.js'
import { type Face, readFace } from '../text/face.js'
import { color, type Item, items, num, object, radians, sample, vector } from './properties.js'
import { type Budget, shapes } from './shapes.js'
import { letters } from './text.js'

// Never pass an animation-provided URL to the general-purpose image loader.
function resource(base: string | undefined, path: unknown, directory: unknown = '') {
  if (typeof path !== 'string' || !path || typeof directory !== 'string') return
  if (path.startsWith('data:')) {
    const comma = path.indexOf(',')
    if (comma < 0) return
    const header = path.slice(0, comma).toLowerCase()
    if (header.endsWith(';base64')) return Buffer.from(path.slice(comma + 1), 'base64')
    return svgData(path)
  }
  if (!base || isAbsolute(directory) || isAbsolute(path)) return
  try {
    const root = realpathSync(base)
    const file = realpathSync(resolve(root, directory, path))
    const local = relative(root, file)
    if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) return
    const info = statSync(file)
    if (info.isFile() && info.size <= 64 * 1024 * 1024) return readFileSync(file)
  } catch {
    // Missing assets leave the rest of the composition usable.
  }
}

export class Assets {
  readonly sources = new Map<unknown, Item>()
  readonly #images = new Map<Item, Image>()
  readonly #fonts = new Map<unknown, { family: string; style: string; face?: Face }>()
  readonly #glyphs = new Map<string, Item>()

  readonly #base?: string

  constructor(doc: Item, base?: string) {
    if (base) this.#base = resolve(base)
    for (const asset of items(doc.assets)) this.sources.set(asset.id, asset)
    for (const font of items(object(doc.fonts).list)) {
      const bytes = resource(this.#base, font.fPath)
      this.#fonts.set(font.fName, {
        family: typeof font.fFamily === 'string' ? font.fFamily : 'sans-serif',
        style: typeof font.fStyle === 'string' ? font.fStyle : '',
        face: bytes && readFace(bytes),
      })
    }
    for (const glyph of items(doc.chars))
      this.#glyphs.set(`${glyph.fFamily}/${glyph.style}/${glyph.ch}`, glyph)
  }

  drawImage(ctx: Context, asset: Item) {
    let image = this.#images.get(asset)
    if (!image) {
      image = new Image()
      const bytes = resource(this.#base, asset.p, asset.u)
      if (bytes) image.src = bytes
      this.#images.set(asset, image)
    }
    if (image.width && image.height)
      ctx.drawImage(image, 0, 0, num(asset.w, image.width), num(asset.h, image.height))
  }

  drawText(ctx: Context, layer: Item, time: number, budget: Budget) {
    const doc = object(sample(object(layer.t).d, time).start)
    if (typeof doc.t !== 'string') return
    const size = num(doc.s, 16)
    if (size <= 0) return
    const font = this.#fonts.get(doc.f)
    const family = font?.family ?? (typeof doc.f === 'string' ? doc.f : 'sans-serif')
    const style = font?.style ?? ''
    const weight = /bold/i.test(style) ? 'bold' : 'normal'
    const slant = /italic/i.test(style) ? 'italic' : 'normal'
    const spacing = (num(doc.tr) * size) / 1000
    ctx.font = `${slant} ${weight} ${size}px "${family.replaceAll('"', '')}"`
    if (font?.face) {
      const state = frame(ctx.canvas).state
      state.font = { ...state.font, localFace: font.face }
    }
    ctx.letterSpacing = `${spacing}px`
    ctx.fillStyle = color(vector(doc.fc, time, [0, 0, 0]))
    ctx.strokeStyle = color(vector(doc.sc, time, [0, 0, 0]))
    ctx.lineWidth = num(doc.sw)
    ctx.textAlign = doc.j === 1 ? 'right' : doc.j === 2 ? 'center' : 'left'
    const align = doc.j === 1 ? 1 : doc.j === 2 ? 0.5 : 0
    const [left, top] = vector(doc.ps, time)
    const x = left + align * vector(doc.sz, time)[0]
    let y = top - num(doc.ls)
    const lines = doc.t.split(/\r\n?|\n/)
    const animators = items(object(layer.t).a)
    const runs = animators.length ? letters(lines, animators, doc, time, budget) : undefined
    const draw = (text: string, x: number, y: number) => {
      const stroke = doc.sc && num(doc.sw) > 0
      if (stroke && !doc.of) ctx.strokeText(text, x, y)
      if (doc.fc || !stroke) ctx.fillText(text, x, y)
      if (stroke && doc.of) ctx.strokeText(text, x, y)
    }
    const scale = size / 100
    for (const [row, line] of lines.entries()) {
      const run = runs?.[row]
      const chars = run ? run.map((g) => g.ch) : this.#glyphs.size ? Array.from(line) : []
      const glyphs = this.#glyphs.size ? chars.map((ch) => this.#glyphs.get(`${family}/${style}/${ch}`)) : []
      const outlines = glyphs.length && glyphs.every((g) => g !== undefined)
      if (!run && !outlines) draw(line, x, y)
      else {
        ctx.save()
        ctx.textAlign = 'left'
        ctx.letterSpacing = '0px'
        const advances = chars.map((ch, i) =>
          outlines ? num(glyphs[i].w) * scale : ctx.measureText(ch).width,
        )
        const gap = (i: number) =>
          i === 0 ? 0 : spacing + ((run?.[i - 1].tracking ?? 0) + (run?.[i].tracking ?? 0)) / 2
        const width = advances.reduce((total, advance, i) => total + gap(i) + advance, 0)
        let pen = x - align * width
        for (const [i, advance] of advances.entries()) {
          pen += gap(i)
          const g = run?.[i]
          ctx.save()
          ctx.translate(pen, y)
          if (g) {
            ctx.translate(advance / 2 + g.x, g.y)
            ctx.rotate(g.rotation * radians)
            ctx.scale(g.sx, g.sy)
            ctx.translate(-advance / 2 - g.ax, -g.ay)
            ctx.globalAlpha *= g.alpha
            ctx.fillStyle = color(g.fill)
            ctx.strokeStyle = color(g.stroke)
            ctx.lineWidth = g.width
          }
          if (outlines) {
            ctx.scale(scale, scale)
            const fill = { ty: 'fl', c: g?.fill ?? doc.fc ?? [0, 0, 0] }
            shapes(ctx, items(object(glyphs[i].data).shapes), time, budget, 0, [fill])
          } else draw(chars[i], 0, 0)
          ctx.restore()
          pen += advance
        }
        ctx.restore()
      }
      y += num(doc.lh, size * 1.2)
    }
  }
}
