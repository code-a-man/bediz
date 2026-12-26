import { type Image, images, svgViewport } from '../image/assets.js'
import { ImageData, type ImageDataArray, pixelBytes } from '../image/pixels.js'
import type { Canvas } from './canvas.js'
import { CanvasPattern, frame, isCanvas, modesForPattern, type Repetition } from './frame.js'
import { domString, invalid, requireArgs } from './webidl.js'

export function createPattern(
  target: Canvas,
  count: number,
  source: Canvas | Image | ImageData<ImageDataArray>,
  repetition: Repetition,
): CanvasPattern | null {
  const prefix = "Failed to execute 'createPattern' on 'CanvasRenderingContext2D': "
  requireArgs(prefix, count, 2)
  const canvas = isCanvas(source)
  const image = images.has(source as Image)
  if (!canvas && !image && !(source instanceof ImageData)) {
    invalid(prefix, "The provided value is not of type '(CanvasElement or Image or ImageData or SVGCanvas)'.")
  }
  const value = repetition === null ? '' : domString(repetition, prefix)
  const repeat = modesForPattern.findIndex((v) => v === (value || 'repeat'))
  if (repeat < 0) {
    const message = `${prefix}The provided type ('${value}') is not one of 'repeat', 'no-repeat', 'repeat-x', or 'repeat-y'.`
    if (typeof DOMException === 'undefined')
      throw Object.assign(new Error(message), { name: 'SyntaxError', code: 12 })
    throw new DOMException(message, 'SyntaxError')
  }
  // Conversion of repetition may have changed the source, even its prototype.
  if (canvas) {
    const f = frame(source)
    return new CanvasPattern(
      { data: f.pixels('createPattern'), width: f.w, height: f.h, colorSpace: f.space },
      repeat,
      'canvas',
    )
  }
  if (image) {
    const state = images.get(source as Image)
    if (state?.broken)
      throw new DOMException(`${prefix}Source image is in the 'broken' state.`, 'InvalidStateError')
    if (state?.svg) {
      const { width, height } = svgViewport(state.svg, frame(target).w, frame(target).h)
      return width && height ? new CanvasPattern({ svg: state.svg, width, height }, repeat, 'svg') : null
    }
    if (!state?.bitmap) return null
    return new CanvasPattern(state.bitmap, repeat, 'image')
  }
  const { width, height, data, colorSpace } = source as ImageData<ImageDataArray>
  if (!width || !height) throw new Error('Failed to copy image data')
  if (!data.byteLength) throw new Error('ImageData pixel buffer is detached')
  return new CanvasPattern({ data: pixelBytes(data), width, height, colorSpace }, repeat, 'data')
}
