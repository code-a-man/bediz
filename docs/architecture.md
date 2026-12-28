# How Bediz renders a frame

There are two entry points. A Blood program draws directly into a CPU surface. A Node.js program records commands and sends them to the same renderer when it needs pixels, a query or an export. Neither route links a second graphics engine.

## Follow a fill

1. [CanvasRenderingContext2D](../packages/bediz/src/canvas/context.ts) converts JavaScript values. [Frame](../packages/bediz/src/canvas/frame.ts) stores the paint, transform, clip, drawing state and referenced images. A resize creates a fresh frame.
2. [Path recording](../packages/bediz/src/canvas/draw-path.ts) takes the current geometry. A subsequent edit to a Path2D object cannot change an earlier draw. Solid fills can reuse a coverage mask when the path, transform, dimensions and fill rule agree.
3. The [Node client](../packages/bediz/src/native/binding.ts) packages commands and buffers. Long line runs and suitable polygons use binary coordinates. For current-path fills the next `beginPath()` makes the preceding contour safe to batch. The source retains the original commands for later strokes and clips. Font and image bytes travel separately from the JSON command list.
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

A raster frame permits up to 67,108,864 pixels (256 MiB in RGBA8), one million commands and 256 MiB of referenced data. The Node image decoder accepts up to 257 MiB of encoded input. Individual codecs can impose tighter limits. For non-interlaced RGBA8 PNGs, [large-image decoding](../src/codecs/png_decode.blood) accounts for scanline filter bytes separately and reconstructs the pixels in place. This lets an 8192 × 8192 frame use the full pixel budget.

Reading pixels can require replaying the frame. A complete pixel replacement discards prior paints while retaining the state and current path. Drawing from another canvas can reuse a private snapshot until that source changes. For eligible RGBA8 sources the renderer writes straight into a fresh shared buffer. Each later edit invalidates the snapshot while queued jobs retain their original bytes.

`encodeSync` renders on the caller. `encode` queues snapshots in call order within each JavaScript isolate. [PNG jobs](../bindings/node/async_png.blood) use the Node.js thread pool and read private copies of the input buffers. The isolate retains one idle PNG encoder for reuse. Other formats run on a [worker](../packages/bediz/src/worker.ts) that transfers the result buffer back. A burst of concurrent calls can retain multiple inputs. Bound application concurrency for large images.

The default pixel format is RGBA8. Opting into [Float16](../src/canvas/float16.blood) allocates eight bytes per pixel. Bediz computes [blends](../src/paint/blend_half.blood) in floating point and rounds to half precision on storage. Conversion to byte channels happens at byte-oriented boundaries such as PNG export.

`encodeStream()` snapshots the commands at call time. The first read renders the surface on the worker. Later pulls resume the [encoder](../src/codecs/stream.blood), and cancelling releases the pending surface. Each JavaScript chunk is at most 64 KiB. The rendered frame remains in memory during encoding. PNG emits IDAT chunks across a single deflate stream, and JPEG uses restart markers at band boundaries. Large WebP streams count bytes before writing the RIFF header. That extra pass can increase latency. Small images may fit in one band. Compression choices and encoded sizes can differ from `encodeSync()`.

[Font coverage queries](../bindings/node/request.blood) pass UTF-8 text with a one-byte operation tag and the registered font in a separate buffer. When the readback cache is empty, the first query can keep the validated face for the next draw. A weak reference identifies the private registration snapshot. Probing a fallback leaves an existing cached face in place.

[Glyph masks](../src/text/glyph_cache.blood) are restricted to one active face, 256 glyphs and 1 MiB of mask data. Path fills and eligible solid text strokes share a separate cache of up to 512 entries and 1 MiB of mask data. Stroke masks retain the edge interpolation flags so they can be reused over different backgrounds. The cache can skip work only when replay would produce the same pixels.

## Native dependencies

The core uses the Blood packages pinned in [package.lock](../package.lock). The Blood image package handles JPEG and lossless WebP. The [VP8 encoder](../src/codecs/webp/) samples macroblocks to estimate coefficient probabilities and reconstructs only the edges needed for prediction. The Node-API entry and command execution are written in Blood.

The Node module links [libavif and libaom](../bindings/node/build-avif.sh) statically for AVIF. The [C adapter](../bindings/node/avif.c) owns the codec objects. Blood handles [RGBA conversion](../bindings/node/avif_encode.blood), [YUV decoding and color profiles](../bindings/node/avif.blood) and [display transforms](../bindings/node/avif_io.blood). Files with multiple frames return the first frame.

Both Node text modes can request [platform layout](../bindings/node/text_layout.c) for complex scripts. CoreText supplies glyph positions and visual order on macOS. Linux links a private HarfBuzz with built-in Unicode tables for shaping and loads FriBidi on demand for mixed-direction text. [Blood](../src/text/layout.blood) draws the outlines and falls back to its own layout when a service is unavailable. For [color emoji](../packages/bediz/src/text/emoji.ts), macOS supplies an RGBA bitmap and Linux supplies an embedded PNG from a compatible bitmap font. Blood decodes the PNG and composites the glyph. Standalone Blood programs do not use the Node adapters.

On macOS, the optional `system` text renderer also uses a [CoreText adapter](../bindings/node/system_font.c) for glyph positions, ink bounds and smoothed glyph masks. [Blood](../bindings/node/system_font.blood) places the run, converts the mask to coverage and composites it into the canvas. The mask path handles single runs of solid text with an identity transform and no shadows or filters.

The [builder](../bindings/node/build.sh) links a native module for the host. [Packaging](../packages/pack.mjs) checks all seven binary headers, the Linux C library and the Node-API entry point and builds the JavaScript in a temporary directory. The [bundler configuration](../packages/bediz/tsdown.config.ts) disables minification and filename hashes. The main package ships JavaScript, declarations and the geometry helper. Its optional dependencies pin one package per native target. The [loader](../packages/bediz/src/native/binding.ts) uses a local build when present, otherwise it loads the matching platform package and checks its version. Each package links to the tagged source in `NOTICE`. An offline install runs [package and codec checks](../packages/smoke.mjs) and TypeScript consumer tests.
