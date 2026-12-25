# How Bediz renders a frame

There are two entry points. A Blood program draws directly into a CPU surface. A Node.js program records commands and sends them to the same renderer when it needs pixels, a query or an export. Neither route links a second graphics engine.

## Follow a fill

1. [CanvasRenderingContext2D](../packages/bediz/src/canvas/context.ts) converts JavaScript values. [Frame](../packages/bediz/src/canvas/frame.ts) stores the paint, transform, clip, drawing state and referenced images. A resize creates a fresh frame.
2. [Path recording](../packages/bediz/src/canvas/draw-path.ts) takes the current geometry. A subsequent edit to a Path2D object cannot change an earlier draw. Solid fills can reuse a coverage mask when the path, transform, dimensions and fill rule agree.
3. The [Node client](../packages/bediz/src/native/binding.ts) packages commands and buffers. Long line runs and suitable polygons use binary coordinates. Font and image bytes travel separately from the JSON command list.
4. The [Node-API entry](../bindings/node/addon.blood) reads the buffers. [Request handling](../bindings/node/request.blood) separates measurement, decoding and resource operations from [drawing](../bindings/node/render.blood).
5. The core transforms [geometry](../src/geometry/), computes [pixel coverage](../src/raster/) and combines a [paint](../src/paint/) with the destination [surface](../src/canvas/surface.blood). The rasterizer uses direct spans for simple regions and a general edge sweep for overlapping contours. Node selects [browser coverage](../src/raster/polygon.blood) for supported geometry, using quarter-pixel scan bands and fixed-point edge positions. The standalone Blood API defaults to continuous coverage.

## Where changes belong

| Area | Blood | JavaScript interface |
| --- | --- | --- |
| Surface state, alpha and pixels | [canvas](../src/canvas/) | [canvas](../packages/bediz/src/canvas/) |
| Curves, bounds and stroke outlines | [geometry](../src/geometry/) | [Path2D](../packages/bediz/src/canvas/path.ts) |
| Edge coverage, spans and masks | [raster](../src/raster/) | [Path recording](../packages/bediz/src/canvas/draw-path.ts) |
| Gradients, blending and effects | [paint](../src/paint/) | [CSS parsing](../packages/bediz/src/css/) |
| Font loading and glyphs | [text](../src/text/) | [Font selection and measurement](../packages/bediz/src/text/) |
| Sampling, scaling and patterns | [image](../src/image/) | [Image data](../packages/bediz/src/image/) and [drawing](../packages/bediz/src/canvas/draw-image.ts) |
| Raster export | [codecs](../src/codecs/) | [Encoder options](../packages/bediz/src/export/encode.ts) |
| Vector documents | [SVG](../src/svg/) and [PDF](../src/pdf/) | [SVG text](../packages/bediz/src/image/svg-text.ts) and [PDF pages](../packages/bediz/src/export/pdf.ts) |

The directories under `src/` share the Blood namespace `bediz`. A test lives alongside its subject. The [examples](../src/examples/) form a separate workspace member.

## Ownership and limits

A frame permits up to 32 million pixels, one million commands and 256 MiB of referenced data. Reading pixels can require replaying the frame. A complete pixel replacement discards prior paints while retaining the state and current path. Drawing from another canvas can reuse a private snapshot until that source changes.

`encodeSync` renders on the caller. `encode` submits a snapshot to a [worker](../packages/bediz/src/worker.ts) with a FIFO queue per JavaScript isolate. The worker transfers the result buffer back. A burst of concurrent calls can retain multiple inputs. Bound application concurrency for large images.

[Glyph masks](../src/text/glyph_cache.blood) are restricted to one active face, 256 glyphs and 1 MiB of mask data. The Node path mask cache is also bounded. The cache can skip work only when replay would produce the same pixels.

## Native dependencies

The core uses the Blood packages pinned in [package.lock](../package.lock). The official image package decodes JPEG and lossless WebP. The [codec adapter](../bindings/node/codecs.c) supplies libavif and libwebp operations to Node. The Node-API entry and command execution are written in Blood.

On macOS, the optional `system` text renderer uses a [CoreText adapter](../bindings/node/system_font.c) for glyph positions, ink bounds and smoothed glyph masks. [Blood](../bindings/node/system_font.blood) places the run, converts the mask to coverage and composites it into the canvas. The mask path handles single runs of solid text with an identity transform and no shadows or filters. The default portable renderer and standalone Blood programs do not use Apple frameworks.

The [builder](../bindings/node/build.sh) links a native module for the host. [Packaging](../packages/pack.mjs) checks both platforms’ binary headers and builds the JavaScript in a temporary directory. The [bundler configuration](../packages/bediz/tsdown.config.ts) disables minification and filename hashes. The archive includes the TypeScript sources, the original geometry helper, [native build inputs](../packages/bediz/README.md#inspect-the-package) and license notices. An offline install runs [package and codec checks](../packages/smoke.mjs) and TypeScript consumer tests.
