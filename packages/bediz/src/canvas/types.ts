import type { GlobalFonts } from '../text/fonts.js'
import type { CanvasRenderingContext2D as Context } from './context.js'
import type { ContextAttributes } from './frame.js'

export type { ColorSpace as PredefinedColorSpace } from '../image/assets.js'
export type { Float16Pixels as ImageDataFloat16Array } from '../image/pixels.js'
export type {
  Align as CanvasTextAlign,
  Baseline as CanvasTextBaseline,
  Direction as CanvasDirection,
} from '../text/measure.js'
export type {
  Cap as CanvasLineCap,
  ContextAttributes as CanvasRenderingContext2DSettings,
  Join as CanvasLineJoin,
} from './frame.js'
export type { Rule as CanvasFillRule } from './path.js'

export type CanvasPixelFormat = NonNullable<ContextAttributes['colorType']>
export type CanvasToneMapping = NonNullable<ContextAttributes['toneMapping']>
export type CanvasFontKerning = Context['fontKerning']
export type CanvasFontVariantCaps = Context['fontVariantCaps']
export type CanvasTextRendering = Context['textRendering']
export type IGlobalFonts = Omit<typeof GlobalFonts, 'getFamilies' | 'enableSystemFonts' | 'loadSystemFonts'>

// Keep the Canvas mixins in sync with the actual overloads and property types.
export type CanvasCompositing = Pick<Context, 'globalAlpha' | 'globalCompositeOperation'>
export type CanvasDrawPath = Pick<
  Context,
  'beginPath' | 'clip' | 'fill' | 'isPointInPath' | 'isPointInStroke' | 'stroke'
>
export type CanvasFillStrokeStyles = Pick<
  Context,
  'createConicGradient' | 'createLinearGradient' | 'createRadialGradient' | 'fillStyle' | 'strokeStyle'
>
export type CanvasFilters = Pick<Context, 'filter'>
export type CanvasImageData = Pick<Context, 'createImageData' | 'getImageData' | 'putImageData'>
export type CanvasImageSmoothing = Pick<Context, 'imageSmoothingEnabled' | 'imageSmoothingQuality'>
export type CanvasPDFAnnotations = Pick<
  Context,
  'annotateLinkToDestination' | 'annotateLinkUrl' | 'annotateNamedDestination'
>
export type CanvasPath = Pick<
  Context,
  | 'arc'
  | 'arcTo'
  | 'bezierCurveTo'
  | 'closePath'
  | 'ellipse'
  | 'lineTo'
  | 'moveTo'
  | 'quadraticCurveTo'
  | 'rect'
  | 'roundRect'
>
export type CanvasPathDrawingStyles = Pick<
  Context,
  'getLineDash' | 'lineCap' | 'lineDashOffset' | 'lineJoin' | 'lineWidth' | 'miterLimit' | 'setLineDash'
>
export type CanvasRect = Pick<Context, 'clearRect' | 'fillRect' | 'strokeRect'>
export type CanvasSettings = Pick<Context, 'getContextAttributes'>
export type CanvasShadowStyles = Pick<
  Context,
  'shadowBlur' | 'shadowColor' | 'shadowOffsetX' | 'shadowOffsetY'
>
export type CanvasState = Pick<Context, 'isContextLost' | 'reset' | 'restore' | 'save'>
export type CanvasText = Pick<Context, 'fillText' | 'measureText' | 'strokeText'>
export type CanvasTextDrawingStyles = Pick<
  Context,
  | 'direction'
  | 'font'
  | 'fontKerning'
  | 'fontStretch'
  | 'fontVariantCaps'
  | 'lang'
  | 'letterSpacing'
  | 'textAlign'
  | 'textBaseline'
  | 'textRendering'
  | 'wordSpacing'
>
export type CanvasTransform = Pick<
  Context,
  'resetTransform' | 'rotate' | 'scale' | 'setTransform' | 'transform' | 'translate'
>
