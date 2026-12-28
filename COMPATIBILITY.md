# Canvas compatibility

For supported Canvas 2D calls, start by [changing the import](packages/bediz/README.md#use-an-existing-renderer). The Bediz 0.0.3 candidate passed all 391 TypeScript signature checks and 14 rendering checks on macOS arm64 and Linux x64. Text layout, edge coverage and encoded bytes can still differ.

See the [open differences](docs/canvas-audit.md#open-differences) against `@napi-rs/canvas` 1.2.1, including image sampling, stroke edges and text metrics. After building, run `npm run audit:canvas` for API checks and `npm run audit:deep` for pixel and behavior comparisons.

## What works

- Create raster and SVG canvases, load images, register fonts, measure and draw text, and draw paths with fills, strokes, gradients, patterns, transforms and clipping.
- Use pixel reads and writes, alpha compositing, shadows and supported CSS filters. Raster output includes PNG, JPEG, WebP, AVIF and GIF. Use [GifEncoder](packages/bediz/README.md#encode-an-animated-gif) for multiple frames.
- Render [Lottie JSON frames](packages/bediz/README.md#render-a-lottie-frame) from a file, string or Buffer. The [audit](docs/canvas-audit.md#what-the-checks-cover) lists rendering limits.
- Use `Path2D`, `DOMMatrix`, `DOMPoint` and `DOMRect`. Test path operations and edge coverage with application-specific fixtures.
- Load SVG images with embedded styles, linear and radial gradients, pattern fills, masks, filter chains, inline images and symbol instances. Export SVG and create PDF documents. SVG text conversion handles a restricted set of elements and attributes. Some effects require rasterization.

The public surface is defined by the [package entry](packages/bediz/src/index.ts). [ESM](packages/bediz/test/import.mts) and [CommonJS](packages/bediz/test/require.cts) consumers are type-checked against the packed declarations.

## Upstream results

The following results are historical. We tested the Bediz 0.0.1 npm archive across 17 selected groups. It passed **758 of 758** executed cases on macOS arm64 (Node.js 24.15.0) and **755 of 755** on Linux x64 (Node.js 24.12.0). The upstream runner skipped two cases on macOS and four on Linux. Skips are excluded from both totals. These are test cases from the [reference checkout](https://github.com/Brooooooklyn/canvas/tree/83d39352c3ad12103edaa1cdbde1af3c0c1c5758/__test__). The test revision differs from the npm release used in the benchmarks. These results cover the selected cases only.

| Suite | macOS passes | Linux passes | What to check |
| --- | ---: | ---: | --- |
| default | 240 | 240 | Cubic, quadratic and arc stroke coverage |
| fonts | 70 | 67 | Apple Chancery and STIX Two Math widths |
| svgImage | 21 | 21 | Large off-canvas effects and rotated or flipped SVG pixels |
| pathkit | 31 | 31 | Simplifying a stroke around a cubic path |
| alpha | 19 | 19 | Glyph edges on opaque canvases and letter-spaced cursive text |
| variable | 22 | 22 | Web font synthesis and glyph ink bounds |
| svgCanvas | 41 | 41 | Exported glyph outlines |
| svgText | 26 | 26 | Converting SVG text into paths |
| pending | 61 | 61 | Pending asynchronous encodes |
| shadow | 52 | 52 | Shadow behavior |
| pattern | 35 | 35 | Pattern arguments, lifetime and color space |
| image | 35 | 35 | Image loading, snapshots and canvas isolation |
| pdf | 31 | 31 | Pages and annotations |
| filter | 27 | 27 | Filter parsing and rendering |
| output | 27 | 27 | Image encoding and snapshot lifetime |
| avif | 12 | 12 | AVIF encoding and decoding |
| settings | 8 | 8 | Context attributes |

The selected checks include exact pixel totals and SVG serialization snapshots. Generated Canvas arcs export as quadratic curves. Imported SVG arc commands retain their A verbs. The 0.0.1 tests covered radial fills on paths with explicit user-space gradients.

The 0.0.1 Node.js package passed 178 tests on Apple Silicon and 174 on Linux x64, where four macOS-specific tests were skipped. The package and Blood test suites are separate from the upstream matrix.

The 0.0.1 Linux tests covered single-word Arabic joining. The [local build audit](docs/canvas-audit.md#what-the-checks-cover) also covers Arabic marks, mixed-direction text, Devanagari and color emoji.

## Reproduce a suite

Use the [development setup](docs/build.md) first. Run `npm ci` in the repository root for the reference npm dependencies. The test adapter needs the upstream sources at the revision above in `others/napi-rs-canvas`. AVA is installed in a temporary directory.

```sh
mkdir -p .build/napi-spec
npm install --prefix .build/napi-spec --ignore-scripts --no-audit --no-fund ava@8.6.0
node bench/upstream.mjs napi filter
node bench/upstream.mjs bediz filter
```

Replace `filter` with any suite name in the table. Omitting the name runs `default`. The [adapter](bench/upstream.mjs) redirects module and fixture paths in a temporary copy, strips TypeScript and retains the upstream expectations. Failing suites return a nonzero exit code.

## Migration notes

- Use explicit font files for predictable output. Both the default `portable` mode and `system` mode can use [platform services](docs/architecture.md#native-dependencies) for complex scripts and color emoji. Font selection and antialiasing can differ between platforms. Verify complex scripts and fallback on the target OS.
- A context created with `alpha: false` starts black. Transparent resets and antialiased boundaries deserve pixel tests. With `colorType: 'float16'`, drawing and compositing use a half-float surface. Byte-oriented filters and encoders can still lose precision.
- `loadImage()` selects the largest valid ICO entry from embedded PNGs and supported Windows bitmaps.
- `encodeStream()` supports PNG, JPEG and WebP. Compare decoded pixels when checking streamed output. Compression and container layout may differ from the single-buffer encoders.
- SVG `getContent()` consumes the current document. Finish a PDF with `close()`. See the [SVG tests](packages/bediz/test/svg-canvas.test.ts) and [PDF tests](packages/bediz/test/pdf.test.ts).
- AVIF uses libavif with libaom. Bediz decodes the first frame and encodes 8-bit still images. For lossless output use quality 100, alpha quality 100 and 4:4:4 chroma. The encoder accepts up to 64 threads. The [interoperability test](bench/image/avif-decode.mjs) compares decoded pixels for files written by both Bediz and `@napi-rs/canvas`.
- WebP quality 100 uses lossless VP8L. Lower qualities use VP8 with lossless alpha. File sizes and lossy pixels can differ between encoders.
