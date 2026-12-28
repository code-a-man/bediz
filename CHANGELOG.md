# Changelog

## 0.0.3 (unreleased)

### PNG export and rendering

- Fixed long stalls when exporting PNGs with outlined text. Repeated draws can reuse glyph outlines and masks while applying the current position, color and stroke settings.
- Moved asynchronous PNG encoding to the Node.js thread pool, removing the JavaScript worker startup cost from the first `encode('png')` call. Queued exports keep their call order and capture the canvas at the time of each call. `encodeStream()` still uses a worker.
- Reduced copying when reading and writing RGBA pixels, resizing images and drawing repeated sprites. Full-frame reads skip transparent spans.
- Reduced rasterization work for dense paths, round and bevel joins, and clipped gradients. Optimized channel conversion for lossless 4:4:4 AVIF.

### Text and fonts

- Linux packages now include HarfBuzz 15.2.0 for text shaping. FriBidi remains optional for mixed-direction text. macOS uses CoreText for complex scripts.
- Improved right-to-left spacing, combining accent placement and color emoji rendering. Common emoji sequences, including flags and skin tones, take less work to identify on first use.
- When the families in `ctx.font` lack a Japanese, Chinese or Korean glyph, Bediz now checks installed fonts if system font loading is enabled. Set `ctx.lang` to `ja`, `zh` or `ko` to guide the choice for shared Han characters. The first lookup can load a large font. For consistent results across machines, [register the same font file](packages/bediz/README.md#installation) and name it in `ctx.font`.

### SVG and Lottie

- Fixed SVGs that lost palette colors or viewport backgrounds. CSS variables now respect scope across `<use>` instances and embedded SVG images. Gradient stops honor inherited `currentColor` and percentage opacity.
- Corrected SVG font selection and baseline alignment for text and `<tspan>` elements. Added support for reading SVGs with curly quotes around root attributes or a duplicated `viewBox` tail.
- Fixed embedded SVG artwork and animated radial gradient highlights in Lottie. Lottie JSON can now start with a UTF-8 byte order mark.

### Benchmarks

- The [44-workload suite](bench/README.md#variable-input-suite) changes the input on every timed request and checks the output. For example, profile cards vary the name, rank, level, XP and avatar tint while sharing the background.
- The [Apple M4 and Linux x64 results](BENCHMARK.md) report median throughput over four rounds after warmup. They exclude startup and first-use costs. Use the same variable-input suite for version comparisons. The historical 0.0.2 report used repeated inputs.

## 0.0.2

### Rendering and encoding

- Improved PNG filtering and DEFLATE compression for charts, text and other images with large uniform regions. Encoded size can change with the new compression strategy.
- Reduced copying during canvas snapshots, image resizing and worker transfers. Streaming encoders now produce chunks on demand and release the frame on cancellation.
- Added animated GIF encoding, Lottie frame rendering, ICO loading, JPEG orientation handling and PNG and JPEG metadata.
- Added Float16 canvas storage and blending. Fixed brightness filtering of extended channels and preserved solid Display P3 colors on P3 canvases.

### Canvas compatibility

- Added the `@code-a-man/bediz/node-canvas` entry point and `clearAllCache()`.
- Expanded OpenType shaping, bidirectional text, color emoji and variable font support. Fixed accent placement and measurement for supported composed glyphs.
- Fixed `drawCanvas` clipping and negative dimensions. Expanded SVG gradients, patterns, masks, filters and embedded image support.

### Runtime

- Split the native renderer into platform packages. A standard npm install downloads the JavaScript package and one matching native module.
- Lowered the Node.js minimum from 24 to 18. Development tools still require Node.js 24.
- Added build targets for Intel Macs, Linux arm64, Alpine Linux and Windows x64.
- Linux x64 builds require x86-64-v3. Virtual machines must expose these CPU features to the guest.

See the [benchmark results](BENCHMARK.md) and [compatibility notes](COMPATIBILITY.md) for tested configurations and remaining differences.
