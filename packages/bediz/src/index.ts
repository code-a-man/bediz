export { DOMMatrix, type DOMMatrix2DInit, DOMPoint, DOMRect } from '../vendor/geometry.cjs'
export {
  Canvas,
  CanvasElement,
  createCanvas,
  SVGCanvas,
  type SvgCanvas,
} from './canvas/canvas.js'
export { CanvasRenderingContext2D, type SKRSContext2D } from './canvas/context.js'
export { type CanvasPattern, type ContextAttributes, SvgExportFlag } from './canvas/frame.js'
export { FillType, Path2D, PathOp, StrokeCap, StrokeJoin, type StrokeOptions } from './canvas/path.js'
export type { ConvertToBlobOptions, ImageMime } from './export/encode.js'
export { PDFDocument, type PDFMetadata, type Rect } from './export/pdf.js'
export {
  type ColorSpace,
  Image,
  ImageData,
  type ImageDataSettings,
  loadImage,
} from './image/assets.js'
export { convertSVGTextToPath } from './image/svg-text.js'
export {
  type AvifConfig,
  ChromaSubsampling,
  type EncodeFormat,
  type JpegEncodeOptions,
  type PngEncodeOptions,
} from './native/binding.js'
export type { CanvasFontStretch, FontFaceDescriptors, FontVariationAxis } from './text/face.js'
export {
  FontKey,
  GlobalFonts,
  getTextRenderer,
  setTextRenderer,
  type TextRenderer,
} from './text/fonts.js'
export type { TextMetrics } from './text/measure.js'

export const PngFilter = { None: 8, Sub: 16, Up: 32, Avg: 64, Paeth: 128, All: 248 } as const
