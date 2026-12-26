import { clearImageCaches } from './image/assets.js'
import { clearRenderCaches } from './native/binding.js'
import { clearEmojiCache } from './text/emoji.js'
import { clearFontCaches } from './text/fonts.js'
import { clearMeasurements } from './text/measure.js'

export function clearAllCache() {
  clearRenderCaches()
  clearImageCaches()
  clearFontCaches()
  clearEmojiCache()
  clearMeasurements()
}

export {
  DOMMatrix,
  type DOMMatrix2DInit,
  type DOMMatrixInit,
  type DOMMatrixReadOnly,
  DOMPoint,
  type DOMPointInit,
  type DOMPointReadOnly,
  DOMRect,
  type DOMRectInit,
  type DOMRectReadOnly,
  type OmitMatrixMethod,
  type OmitNeverOfMatrix,
} from '../vendor/geometry.cjs'
export {
  Canvas,
  CanvasElement,
  createCanvas,
  SVGCanvas,
  type SvgCanvas,
} from './canvas/canvas.js'
export {
  CanvasRenderingContext2D,
  type GlobalCompositeOperation,
  type SKRSContext2D,
} from './canvas/context.js'
export {
  type CanvasGradient,
  type CanvasPattern,
  type ContextAttributes,
  type ImageSmoothingQuality,
  SvgExportFlag,
} from './canvas/frame.js'
export { FillType, Path2D, PathOp, StrokeCap, StrokeJoin, type StrokeOptions } from './canvas/path.js'
export type * from './canvas/types.js'
export type { ConvertToBlobOptions, ImageMime } from './export/encode.js'
export {
  type GifConfig,
  GifDisposal,
  GifEncoder,
  type GifEncoderConfig,
  type GifFrameConfig,
} from './export/gif.js'
export { PDFDocument, type PDFMetadata, type Rect } from './export/pdf.js'
export {
  type ColorSpace,
  Image,
  ImageData,
  type ImageDataArray,
  type ImageDataPixelFormat,
  type ImageDataSettings,
  type LoadImageOptions,
  loadImage,
} from './image/assets.js'
export { convertSVGTextToPath } from './image/svg-text.js'
export { LottieAnimation, type LottieAnimationOptions, type LottieRenderRect } from './lottie/animation.js'
export {
  type AvifConfig,
  ChromaSubsampling,
  type EncodeFormat,
  type ImageMetadata,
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
export type PngFilter = (typeof PngFilter)[keyof typeof PngFilter]
