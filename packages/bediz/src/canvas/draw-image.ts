import { type Image, imageLevel, images, inSpace, svgTile, svgViewport } from '../image/assets.js'
import { maxRasterPixels } from '../image/pixels.js'
import { type Command, job, render } from '../native/binding.js'
import type { Canvas } from './canvas.js'
import type { CanvasRenderingContext2D } from './context.js'
import { type Frame, frame, isCanvas, qualities } from './frame.js'

export type ImageArgs =
  | [number, number]
  | [number, number, number, number]
  | [number, number, number, number, number, number, number, number]

// Recorded matrices are absolute, including resetTransform inside a picture.
function replayCommand(cmd: Command, matrix: number[]): Command {
  if (cmd.op !== 'matrix') return cmd
  const [a, b, c, d, e, f] = matrix
  const [u, v, r, s, x, y] = cmd.args
  return {
    ...cmd,
    args: [a * u + c * v, b * u + d * v, a * r + c * s, b * r + d * s, a * x + c * y + e, b * x + d * y + f],
  }
}

export function drawCanvas(context: CanvasRenderingContext2D, source: Canvas, args: ImageArgs) {
  if (![2, 4, 8].includes(args.length)) throw new TypeError('Invalid drawCanvas arguments')
  if (!args.every(Number.isFinite)) return
  const src = frame(source)
  const dest = frame(context.canvas)
  if (src.empty || !src.alpha || src.colorType === 'float16' || src.space !== 'srgb' || dest.space !== 'srgb')
    return context.drawImage(source, ...args)
  const state = dest.state
  const [a, b, c, d, e, f] = state.matrix
  let [x, y, sw, sh, dx, dy, dw, dh] =
    args.length === 8 ? args : [0, 0, src.w, src.h, ...args, ...(args.length === 2 ? [src.w, src.h] : [])]
  if (!sw || !sh || !dw || !dh) return
  // Negative sizes extend left or up without mirroring the picture.
  if (sw < 0 || sh < 0 || dw < 0 || dh < 0) {
    x += Math.min(0, sw)
    y += Math.min(0, sh)
    dx += Math.min(0, dw)
    dy += Math.min(0, dh)
    sw = Math.abs(sw)
    sh = Math.abs(sh)
    dw = Math.abs(dw)
    dh = Math.abs(dh)
  }
  // Clip both rectangles proportionally before replaying at destination resolution.
  if (x < 0 || y < 0 || x + sw > src.w || y + sh > src.h) {
    const left = Math.max(0, x)
    const top = Math.max(0, y)
    const sx = dw / sw
    const sy = dh / sh
    sw = Math.min(src.w, x + sw) - left
    sh = Math.min(src.h, y + sh) - top
    if (sw <= 0 || sh <= 0) return
    dx += (left - x) * sx
    dy += (top - y) * sy
    dw = sw * sx
    dh = sh * sy
    x = left
    y = top
  }

  // Plain vector commands can execute inside the destination's clip. Keep
  // the current path separate and balance any unmatched source saves.
  if (
    src !== dest &&
    !src.resources.length &&
    state.globalAlpha === 1 &&
    state.globalCompositeOperation === 'source-over' &&
    !state.shadowColor &&
    state.filter === 'none' &&
    !src.commands.some((cmd) => cmd.op === 'blend' || cmd.op === 'clearRect') &&
    src.commands.length + dest.commands.length + src.stack.length + 6 <= 1000000
  ) {
    const sx = dw / sw,
      sy = dh / sh
    const tx = dx - x * sx,
      ty = dy - y * sy
    const m = [a * sx, b * sx, c * sy, d * sy, a * tx + c * ty + e, b * tx + d * ty + f]
    if (!m.every(Number.isFinite)) return
    dest.add('pushPath')
    dest.add('save')
    dest.add('matrix', m)
    dest.add('clipRect', [x, y, sw, sh])
    for (const cmd of src.commands) dest.commands.push(replayCommand(cmd, m))
    for (let i = 0; i <= src.stack.length; i++) dest.add('restore')
    dest.add('popPath')
    return
  }

  // Isolate clears, destination paints and resource-backed commands. Keep
  // the device's 8x8 gradient phase while rendering into a local layer.
  const w = dw * a,
    h = dh * d
  const left = dx * a + e,
    top = dy * d + f
  const ox = left & 7,
    oy = top & 7
  if (
    b ||
    c ||
    a <= 0 ||
    d <= 0 ||
    ![left, top, w, h].every(Number.isSafeInteger) ||
    w <= 0 ||
    h <= 0 ||
    (w + ox) * (h + oy) > maxRasterPixels ||
    (sw === w && sh === h && x === ox && y === oy) ||
    src.commands.some((cmd) => cmd.op === 'putImageData')
  )
    return context.drawImage(source, ...args)
  const sx = w / sw,
    sy = h / sh
  const m = [sx, 0, 0, sy, ox - x * sx, oy - y * sy]
  if (!m.every(Number.isFinite)) return
  const key = [x, y, sw, sh, w, h, ox, oy].join(',')
  let layer = src.layer?.key === key ? src.layer.pixels : undefined
  if (!layer) {
    const commands: Command[] = [{ op: 'matrix', args: m, text: '' }]
    for (const cmd of src.commands) commands.push(replayCommand(cmd, m))
    if (ox || oy) commands.push({ op: 'read', args: [ox, oy, w, h], text: '' })
    layer = render(job(w + ox, h + oy, commands, src.resources, 'raw'))
    if (layer.length <= 4 * 1024 * 1024) src.layer = { key, pixels: layer }
  }
  dest.add('drawImage', [dest.resource(layer), w, h, 0, 0, w, h, dx, dy, dw, dh])
}
export function drawImage(dest: Frame, source: Image | Canvas, args: ImageArgs) {
  if (![2, 4, 8].includes(args.length)) throw new TypeError('Invalid drawImage arguments')
  if (!args.every(Number.isFinite)) return
  const canvas = isCanvas(source)
  const image = canvas ? undefined : images.get(source)
  if (image?.svg) {
    if (args.length === 4 && args.every(Number.isInteger)) {
      const [x, y, w, h] = args
      const [a, b, c, d, e, f] = dest.state.matrix
      if (
        a === 1 &&
        !b &&
        !c &&
        d === 1 &&
        Number.isInteger(e) &&
        Number.isInteger(f) &&
        w > 0 &&
        h > 0 &&
        w <= 32768 &&
        h <= 32768 &&
        w * h <= 1048576
      ) {
        const { width, height } = svgViewport(image.svg, dest.w, dest.h)
        if (!width || !height) return
        const tile = svgTile(image.svg, width, height, w, h, true)
        const id = dest.resource(inSpace(tile, dest.space).data)
        dest.add('drawImage', [id, w, h, 0, 0, w, h, x, y, w, h])
        return
      }
    }
    dest.add('drawSvg', [dest.resource(image.svg.data), ...args], image.svg.renderer)
    return
  }
  let original = image?.bitmap
  if (canvas) {
    const src = frame(source)
    const { w, h } = src
    if (
      src.colorType === 'float16' &&
      dest.colorType === 'float16' &&
      src.space === dest.space &&
      !dest.vector
    ) {
      const rects = args.length === 8 ? args : [0, 0, w, h, args[0], args[1], args[2] ?? w, args[3] ?? h]
      dest.add('drawFloatImage', [dest.resource(src.pixels('drawImage', true)), w, h, ...rects])
      return
    }
    // A fully covered, opaque source has a single sample at every scale.
    // Keep drawImage's sampling and clipping even for this one-texel image.
    const last = src.commands.at(-1)
    if (
      !dest.annotations &&
      !src.empty &&
      !src.snapshot &&
      last?.op === 'fillRect' &&
      last.args.length === 5 &&
      dest.state.imageSmoothingQuality === 'low' &&
      src.space === 'srgb' &&
      dest.space === 'srgb'
    ) {
      const [x, y, width, height, rgba] = last.args
      const full = args.length !== 8 || (args[0] === 0 && args[1] === 0 && args[2] === w && args[3] === h)
      if (
        full &&
        x <= 0 &&
        y <= 0 &&
        x + width >= w &&
        y + height >= h &&
        (rgba & 255) === 255 &&
        src.commands.every((c) => c.op === 'fillRect')
      ) {
        const to = args.length === 2 ? [...args, w, h] : args.slice(-4)
        // Defer expanding a uniform bitmap until SVG serialization.
        if (dest.svg !== undefined) return dest.add('solidImage', [rgba, w, h, ...to])
        const pixel = Buffer.allocUnsafe(4)
        pixel.writeUInt32BE(rgba >>> 0)
        dest.add('drawImage', [dest.resource(pixel), 1, 1, 0, 0, 1, 1, ...to])
        return
      }
    }
    original = { width: w, height: h, data: src.pixels('drawImage'), colorSpace: src.space }
  }
  if (!original) throw new TypeError('Image is not loaded')
  const bitmap = inSpace(original, dest.space)
  const { width: w, height: h } = bitmap
  const rects = args.length === 8 ? args : [0, 0, w, h, args[0], args[1], args[2] ?? w, args[3] ?? h]
  const decode = (!canvas && !dest.vector) || dest.space === 'display-p3'
  if (decode) {
    const [x, y, sw, sh, dx, dy, dw, dh] = rects
    if (!sw || !sh || !dw || !dh) return
    const [a, b, c, d, e, f] = dest.state.matrix
    const left = Math.max(0, Math.floor(Math.min(x, x + sw)))
    const top = Math.max(0, Math.floor(Math.min(y, y + sh)))
    const width = Math.min(w, Math.ceil(Math.max(x, x + sw))) - left
    const height = Math.min(h, Math.ceil(Math.max(y, y + sh))) - top
    if (width <= 0 || height <= 0) return
    const sx = (Math.hypot(a, b) * dw) / sw,
      sy = (Math.hypot(c, d) * dh) / sh
    const aligned =
      a === 1 &&
      d === 1 &&
      !b &&
      !c &&
      left === x &&
      top === y &&
      width === sw &&
      height === sh &&
      [dx + e, dy + f, dw, dh].every(Number.isInteger)
    const level = imageLevel(
      bitmap,
      left,
      top,
      width,
      height,
      sx,
      sy,
      dest.state.imageSmoothingEnabled,
      aligned,
    )
    if (!level) return
    if (level !== bitmap) {
      const kx = level.width / width,
        ky = level.height / height
      dest.add('drawImage', [
        dest.resource(level.data),
        level.width,
        level.height,
        (x - left) * kx,
        (y - top) * ky,
        sw * kx,
        sh * ky,
        dx,
        dy,
        dw,
        dh,
      ])
      return
    }
  }
  const [sx, sy, sw, sh, dx, dy, dw, dh] = rects
  const draw = [dest.resource(bitmap.data), w, h, sx, sy, sw, sh, dx, dy, dw, dh]
  if (!decode && dest.state.imageSmoothingQuality !== 'low') {
    // Canvas uses trilinear sampling on reduction. An undecoded Image
    // uses the nearest mip level at medium and Mitchell at high.
    const quality = qualities.indexOf(dest.state.imageSmoothingQuality)
    draw.push(canvas ? quality : quality + 2)
  }
  dest.add('drawImage', draw)
}
