import { Canvas } from '../canvas/canvas.js'
import type { CanvasRenderingContext2D as Context, GlobalCompositeOperation } from '../canvas/context.js'
import { Path2D, PathOp } from '../canvas/path.js'
import type { Assets } from './assets.js'
import { camera, project } from './camera.js'
import { effects, lumaMatte } from './effects.js'
import { contour } from './geometry.js'
import { type Item, items, num, object, scalar, transform, unit } from './properties.js'
import { Budget, shapes } from './shapes.js'

const blends: GlobalCompositeOperation[] = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
  'lighter',
]

export function viewport(ctx: Context, w: number, h: number) {
  const path = new Path2D()
  path.rect(0, 0, w, h)
  ctx.clip(path)
}

function masks(ctx: Context, layer: Item, time: number) {
  let combined: Path2D | undefined
  for (const mask of items(layer.masksProperties)) {
    if (mask.mode === 'n') continue
    const path = new Path2D()
    contour(path, mask.pt, time)
    if (mask.inv || (!combined && mask.mode === 's')) {
      const bounds = new Path2D()
      bounds.rect(0, 0, ctx.canvas.width, ctx.canvas.height)
      bounds.transform(ctx.getTransform().inverse())
      if (mask.inv) path.op(bounds, PathOp.ReverseDifference)
      if (!combined && mask.mode === 's') combined = bounds
    }
    if (!combined) combined = path
    else
      combined.op(
        path,
        mask.mode === 's' ? PathOp.Difference : mask.mode === 'i' ? PathOp.Intersect : PathOp.Union,
      )
    ctx.globalAlpha *= unit(scalar(mask.o, time, 100) / 100)
  }
  if (combined) ctx.clip(combined, combined.getFillTypeString())
}

function surface(ctx: Context) {
  const layer = new Canvas(ctx.canvas.width, ctx.canvas.height).ctx
  layer.setTransform(ctx.getTransform())
  return layer
}

export function layers(
  ctx: Context,
  list: Item[],
  time: number,
  assets: Assets,
  fps: number,
  width: number,
  height: number,
  budget = new Budget(),
  depth = 0,
) {
  budget.spend(list.length + 1, depth)
  const byIndex = new Map(list.map((layer) => [layer.ind, layer]))
  let cam: ReturnType<typeof camera> | undefined
  function parents(layer: Item) {
    let parent = layer
    const chain: Item[] = []
    while (parent.parent != null) {
      const next = byIndex.get(parent.parent)
      if (!next || chain.includes(next)) return
      budget.spend(1, chain.length)
      chain.push(next)
      parent = next
    }
    return chain
  }
  function draw(target: Context, layer: Item) {
    const chain = parents(layer)?.reverse()
    if (!chain) return
    if (layer.ddd || chain.some((entry) => entry.ddd)) {
      if (!cam) {
        const active = list.find((entry) => entry.ty === 13 && visible(entry))
        cam = camera(active, active ? (parents(active) ?? []) : [], time, width, height)
      }
      project(target, cam, chain, layer, time, budget, (local) => paint(local, layer))
      return
    }
    for (const ancestor of chain) transform(target, object(ancestor.ks), time)
    transform(target, object(layer.ks), time)
    paint(target, layer)
  }

  function paint(target: Context, layer: Item) {
    masks(target, layer, time)
    const asset = assets.sources.get(layer.refId)
    switch (layer.ty) {
      case 0: {
        if (!asset) break
        const w = num(layer.w, num(asset.w))
        const h = num(layer.h, num(asset.h))
        if (w && h) viewport(target, w, h)
        const local = layer.tm ? scalar(layer.tm, time) * fps : (time - num(layer.st)) / (num(layer.sr) || 1)
        layers(target, items(asset.layers), local, assets, fps, w || width, h || height, budget, depth + 1)
        break
      }
      case 1:
        if (typeof layer.sc === 'string') {
          target.fillStyle = layer.sc
          target.fillRect(0, 0, num(layer.sw), num(layer.sh))
        }
        break
      case 2:
        if (asset) assets.drawImage(target, asset)
        break
      case 4:
        shapes(target, items(layer.shapes), time, budget)
        break
      case 5:
        assets.drawText(target, layer, time, budget)
        break
    }
  }

  function visible(layer: Item) {
    if (layer.hd) return false
    if (time === -Infinity) return true
    const start = num(layer.ip)
    const end = num(layer.op)
    return start <= end ? time >= start && time < end : time <= start && time > end
  }

  function isolate(layer: Item, filters: Item[]) {
    const group = surface(ctx)
    group.save()
    if (visible(layer)) draw(group, layer)
    group.restore()
    const m = group.getTransform()
    group.resetTransform()
    return effects(group, filters, time, Math.hypot(m.a, m.b), budget)
  }

  // A track matte supplies coverage for the following layer. Newer
  // documents may use tp to select the same matte for multiple layers.
  for (let i = list.length - 1; i >= 0; --i) {
    const layer = list[i]
    const kind = num(layer.tt)
    const matte = kind >= 1 && kind <= 4 ? (layer.tp != null ? byIndex.get(layer.tp) : list[--i]) : undefined
    if (!visible(layer) || layer.ty === 3 || layer.ty === 13 || layer.td) continue
    const opacity = unit(scalar(object(layer.ks).o, time, 100) / 100)
    if (!opacity) continue
    const blend = blends[num(layer.bm)] ?? 'source-over'
    const filters = items(layer.ef)
    ctx.save()
    if (blend !== 'source-over') ctx.globalCompositeOperation = blend
    ctx.globalAlpha *= opacity
    if (matte || filters.length || ((opacity < 1 || layer.bm) && (layer.ty === 4 || layer.ty === 0))) {
      const group = isolate(layer, filters)
      if (matte) {
        const mask = isolate(matte, items(matte.ef))
        const opacity = unit(scalar(object(matte.ks).o, time, 100) / 100)
        if (kind >= 3) lumaMatte(mask, opacity)
        else group.globalAlpha = opacity
        group.globalCompositeOperation = kind === 1 || kind === 3 ? 'destination-in' : 'destination-out'
        group.drawImage(mask.canvas, 0, 0)
      }
      ctx.resetTransform()
      ctx.drawImage(group.canvas, 0, 0)
    } else draw(ctx, layer)
    ctx.restore()
  }
}
