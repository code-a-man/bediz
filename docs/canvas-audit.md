# Canvas API audit

This audit checks how existing Node.js code behaves when its import changes from `@napi-rs/canvas` 1.2.1 to a local Bediz build. The [upstream suite](../COMPATIBILITY.md#upstream-results) covers a different revision.

## Open differences

The 0.0.3 release candidate passed all 391 signature checks and 14 functional rendering checks on both hosts. The [deep audit](../bench/compat/deep/index.mjs) also checks pixel and value differences against `@napi-rs/canvas` 1.2.1. It covers the same 811 cases on each platform.

| Platform | Node.js | Exact | Different values | Other pixel differences | One level |
| --- | --- | ---: | ---: | ---: | ---: |
| macOS arm64 | 24.15.0 | 425 | 48 | 295 | 43 |
| Linux x64 | 24.21.0 | 405 | 53 | 305 | 48 |

No case produced a blank Bediz image where the reference contained ink. The suite includes platform-specific text metrics and deliberate edge cases. It does not estimate an application's compatibility rate.

### Historical results for 0.0.2

The [deep audit](../bench/compat/deep/index.mjs) compared the [0.0.2 candidate](../BENCHMARK.md#measured-build) with `@napi-rs/canvas` 1.2.1 on Node.js 24.15.0. We repeated the macOS run with the scoped import from the local 0.0.2 npm archive and reproduced all 811 case results.

| Platform | Cases | Exact | Different values | Blank Bediz images | Other pixel differences | One level | Same after premultiplication |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| macOS arm64 | 555 focused examples | 416 | 48 | 0 | 62 | 29 | 0 |
| macOS arm64 | 256 seeded scenes | 9 | 0 | 0 | 239 | 8 | 0 |
| macOS arm64 | 811 total | 425 | 48 | 0 | 301 | 37 | 0 |
| Linux x64 | 555 focused examples | 396 | 54 | 0 | 68 | 37 | 0 |
| Linux x64 | 256 seeded scenes | 8 | 0 | 0 | 242 | 6 | 0 |
| Linux x64 | 811 total | 404 | 54 | 0 | 310 | 43 | 0 |

Linux had 21 additional differences. Ten were within two levels per channel, ten involved text metrics or glyph rendering and one involved system font discovery after clearing the font registry.

These counts describe specific inputs. Multiple cases exercise the same issue. The suite deliberately includes known differences, repeated settings and lossy codecs. Its match rate cannot estimate the share of applications that will work unchanged.

### Functional triage

All 14 [functional checks](../bench/compat/quality.mjs) pass on both hosts. On macOS, the original 396 differences included 13 cases linked to four defects. Ten now match exactly. The other three still differ in glyph rasterization, P3 rounding or Float16 filter precision. All 415 previous exact matches were preserved.

| Fix | Cases | Verification |
| --- | ---: | --- |
| `drawCanvas` clipping | 6 | A thin rectangle retains 9 ink pixels after source clipping and 4 after destination size normalization at all three smoothing qualities. |
| Combining acute accent | 3 | With Space Grotesk Bold at 24 px, both forms of “é” give the same ink and metrics within each renderer. Composition requires a supported glyph. |
| Display P3 solid paints | 3 | P3 red and green retain their full range on a P3 canvas. The orange test gives (255, 128, 26) versus (255, 127, 26) in the reference. |
| Float16 brightness | 1 | `brightness(100%)` preserves the original floating sample. At 75%, the PNG sample is (191, 191, 100, 64) versus (191, 191, 98, 64) in the reference. |

The 386 remaining strict differences on macOS fall into three groups.

- **28 API differences.** Reassigning each of 26 returned style values preserved the painted color in Bediz. The two remaining cases concern the Image constructor and SVG canvas identity. Code that checks strings, exceptions or prototypes can still observe these differences.
- **4 cases for review.** Both engines can brighten partially transparent pixels transferred from an opaque Float16 canvas. Direct, pattern, shadow and cross-profile copies need an explicit rule for interpreting stored alpha.
- **354 cases without a demonstrated defect.** These cover 247 seeded scenes, 36 text and layout cases, 35 geometry and effects cases, 21 sampling cases, 8 lossy exports, 6 Float16 precision differences and 1 P3 rounding difference. The screen below can miss subtle geometry and typography errors.

### Resolved cases on macOS

All 52 previously differing cases in the first group of fixes now match. The PNG rounding change also resolved 13 other byte differences. All 350 previous matches still pass.

| Case prefix | Verified changes |
| --- | --- |
| `embedded/` | All five embedded images match, including JPEG, WebP, GIF and nested SVG. Inline SVG is limited to four levels with shared resource budgets. External URLs stay disabled. |
| `path/`, `interior/`, `hit/` | Union and XOR now match the reference for the curved path with a hole crossed by a rectangle. Checks cover the rendered fill, the hit grid and interior points under both fill rules. |
| `svg-filter/` | All 12 filter samples match. The new cases cover flood, blend, composite, component transfer, morphology, turbulence and merge. Filter primitive subregions and stitched noise remain unsupported. |
| `svg-dash/`, `svg-fill/` | All six dashed paths and lines and all 20 SVG fill samples match, including HSL. |
| `css/`, `stop/` | All 27 fill samples and 27 stop checks match. Relative RGB and HSL, calculated channels and two-color mixes in eight spaces cover the tested syntax. Mixing uses 8-bit input colors and the shorter hue arc. |
| `fonts/ownership/mixed`, `fonts/lifecycle` | File and buffer registrations of the same font retain independent ownership. Batch removal counts both keys. |
| `dimensions/` | Constructor defaults match for nonfinite and nonzero subpixel dimensions. Explicit zero and subsequent setters keep their previous behavior. |

The Node PNG encoder and stream now use canvas readback rounding. A separate check of all 65,536 combinations of one color channel and alpha matched the reference, including a partial SIMD block. The standalone Blood encoder keeps its default half-up rounding.

### Other observable differences on macOS

| Case prefix | Observed behavior |
| --- | --- |
| `drawImage/`, `drawCanvas/` | Medium and high quality image crops differ along the sampling boundary. The 12 remaining canvas copy differences are within one level. |
| `profile/`, `float/` | One Display P3 sample differs by one level. Ten Float16 transfer cases differ in raw bytes, float or byte readback across RGBA8, pattern, filter, shadow and cross-profile copies. Plain Float16 copies match in both alpha modes. |
| `metrics/`, `text/`, `typography/` | Nine of 20 measured runs differ at 0.001 px precision. Portable Space Grotesk Bold at 24 px reports an ascent of 16 versus 17 for “Hello”. System fallback also changes Arabic and mixed Hebrew and digit widths on this Mac. Fifteen rendered runs and all ten stroke variants differ. The stroke tests alone cannot isolate individual typography settings. |
| `style/` | Of 27 inputs, 26 differ in one or more style getters. Assigning `red` returns `#ff0000` for the reference fill and stroke, and `red` for Bediz. The pixels match for this example. |
| `context/identity`, `exceptions/imageOptions` | A Bediz SVG canvas passes `instanceof CanvasElement`. The reference returns false. Bediz accepts the typed Image options object while the reference runtime throws. These need compatibility decisions. |
| `gradient/`, `pattern/` | The radial gradient picks the other color at three pixels on a hard stop. A rotated repeating pattern differs by up to 17 levels. Linear and conic gradients stay within one level. |
| `curves/`, `path/`, `hit/stroke` | Curve fills, clips and strokes differ along edges. The expanded stroke changes four of 256 hit-grid cells. Trim and complement peak at six and five levels. |
| `svg/`, `export/` | Rectangle stroke corners differ at four pixels. The marker differs by one level. Each SVG export flag changes one pixel by at least 16 levels on the dashed rectangle when rendered with the reference decoder. |
| `encode/`, `decode/` | All nine PNG routes and all five source decodes match on the test tile. JPEG blob conversion and seven WebP routes show lossy differences. GIF and AVIF match on this limited input. |
| `lottie/` | Rotation, skew and animated movement differ by one level in the Lottie samples. |
| `scenario/`, `scene/` | The profile card and watermark differ at edges or text. Of 256 seeded scenes, 168 have a pixel differing by at least 16 levels. At that threshold no pixel had a fully transparent 3×3 neighborhood in one output or locally flat neighborhoods in both (within four levels of each center). |

### Scope and interpretation

The runner measures 201 value checks and 610 pixel comparisons sequentially. PNG samples are decoded as stored, without display color management. Other image exports use a common decoder. For each pixel, the largest absolute channel difference after rounding RGB × alpha / 255 and retaining alpha determines the reported delta. `large` counts pixels with delta ≥16 for triage. Strict mode also flags smaller differences. The JSON includes example coordinates and both RGBA samples for the peak difference.

A separate local trace observed 151 of 154 named reference methods from the [runtime inventory](../bench/compat/surface.mjs) across both audits. The remaining three have read-only bindings. The suite calls `GlobalFonts.has`, `LottieAnimation.loadFromData` and `loadFromFile` directly. A call can be indirect or only exercise one argument combination.

The [release script](../packages/pack.mjs) lists seven native targets. The reference also lists Windows arm64, Linux armv7 GNU, Linux riscv64 GNU and Android arm64. These runs cover macOS arm64 and Ubuntu x64. Full PDF rendering, all animation frames, every font and fallback, arbitrary input files, concurrency and resource limits remain outside its scope.

## API and selected behavior checks

The macOS arm64 and Linux x64 builds passed the checks below with Node.js 24.15.0 and TypeScript 7.1.2. The signature count includes inherited methods repeated across interfaces.

| Check | Result |
| --- | --- |
| 2D context members | 84 of 84 present |
| Behavior | 113 of 113 matched |
| Node-canvas behavior | 4 of 4 matched |
| Calls with omitted arguments | 40 of 40 matched |
| TypeScript signatures | 391 of 391 compiled |
| TypeScript usage examples | 53 of 53 compiled |
| Node-canvas TypeScript examples | 22 of 22 compiled |
| CommonJS and ESM exports | 27 of 27 present in each |
| Node-canvas CommonJS and ESM exports | 20 of 20 present in each |
| Explicitly exported type names | 41 of 41 present |

All explicit names are present. The behavior checks cover selected inputs and do not establish pixel equivalence across the full API.

## Package tests

On Node.js 24.15.0 the [local package](build.md#check-the-local-package) passed 302 tests on macOS arm64 and 297 on Linux x64. Five macOS-only tests were skipped on Linux. The offline macOS archive passed the smoke test and both TypeScript import fixtures with install scripts disabled. The focused Blood suite passed 36 tests across Float16, color spaces, images and filters.

### Previous cross-platform run

These results describe the last archive tested on all seven targets, before the color, SVG, system font and large PNG refinements below. It passed offline installation with scripts disabled. The [smoke test](../packages/smoke.mjs) checks both public entries, shared constructors, rendering, encoding, image loading and streams. The full package suite runs separately.

| Environment | Node.js | Package suite |
| --- | --- | --- |
| macOS arm64 | 24.15.0 | 275 passed |
| macOS x64 via Rosetta | 24.15.0 | 275 passed |
| Debian 12 arm64 and x64 | 24.24.0 | 271 passed and 4 macOS-only tests skipped per architecture |
| Alpine arm64 and x64 | 24.24.0 | 271 passed and 4 macOS-only tests skipped per architecture |
| Windows x64 via Wine | 24.15.0 | Smoke test and focused checks for workers, colors, SVG and large canvases |

The Linux runs used an arm64 virtual machine with Rosetta for x64 containers. The x64 macOS and Windows runs used the respective x64 Node.js binaries. For Windows, npm installed the archive with `--os=win32 --cpu=x64` on macOS before running Node.js under Wine. Physical Intel Mac and native Windows hosts remain unverified.

On macOS arm64 the installed archive also passed the smoke test with Node.js 18.0.0, 18.20.8, 20.0.0, 20.20.2, 22.0.0 and 22.24.0. Without `Float16Array`, an explicit `rgba-float16` pixel transfer raises `NotSupportedError`. Floating-point canvases still accept `rgba-float32` data.

## What the checks cover

- **Node-canvas.** The compatibility entry supports both `/node-canvas` and `/node-canvas.js`. The audit compares stream options, JPEG and WebP quality, callbacks and invalid canvas types. [Package tests](../packages/bediz/test/node-canvas.test.ts) also cover font ownership and shared classes. Bediz SVG canvases inherit from `CanvasElement`.

- **Pixels.** The default context stores RGBA8. A context created with `colorType: 'float16'` stores half-float channels and performs blending in floating point. The audit compares both float readback and the raw result of repeated translucent fills. [Float16 tests](../packages/bediz/test/float16.test.ts) cover dirty rectangles, clipping, gradients, canvas snapshots and export. Patterns, shadow and filter intermediates, and cross-color-space image copies still use 8-bit channels. Copying partially transparent pixels from an opaque Float16 canvas into RGBA8 can clamp channels above alpha. This affects raw bytes and float readback.
- **Geometry.** Both path APIs accept iterable corner radii. Disabling antialiasing uses binary shape coverage and preserves paint opacity. Curves and text can cover different edge pixels from Skia.
- **Colors and large images.** The audit samples Lab, LCH, Oklab, Display P3 and Rec. 2020 fills. [Paint tests](../packages/bediz/test/paint.test.ts) check gradient stops, profile conversions and rounding near byte boundaries. [Canvas tests](../packages/bediz/test/canvas.test.ts) round-trip 8192 × 4096 and 8192 × 8192 PNGs and check the last pixel. See [raster and decoder limits](architecture.md#ownership-and-limits).
- **SVG images.** Twelve probes cover gradients, embedded CSS, referenced shapes, masks, Gaussian blur, tiled patterns, symbols, inline PNG data, nested viewports, color matrices and offsets. [SVG tests](../packages/bediz/test/svg-style.test.ts) also check fractional image edges, linear RGB and sRGB blur, percentage sizing and nested transforms. The loader ignores external image URLs.
- **Lottie.** The audit checks metadata, invalid input, seeks, placement, luma mattes, fill effects and camera projection. [Animation tests](../packages/bediz/test/lottie.test.ts) cover 2D layers, assets, masks and GIF export. [Effect tests](../packages/bediz/test/lottie-effects.test.ts) cover tint, fill, tritone, drop shadow, Gaussian blur, projected layers and per-character animation. Layers draw in document order. Intersecting 3D planes, expressions, randomized selectors and arbitrary effect plug-ins are unsupported. Tilted edges and complex text can differ from Skia.
- **Animated GIF.** The audit checks frame dimensions and offsets, loop counts, delays, transparency, disposal, error handling and encoder reuse. [GIF tests](../packages/bediz/test/gif.test.ts) cover buffer ownership and the first decoded frame. The [Blood encoder](../src/codecs/gif_frame.blood) builds local palettes. Frames with more than 256 colors can differ from the reference after color reduction.
- **Text.** The audit compares short Space Grotesk runs to 0.001 px with an explicit language. [OpenType tests](../src/text/features_tests.blood) cover multiple, alternate, nested contextual and reverse substitutions. [CFF2 tests](../packages/bediz/test/cff.test.ts) exercise variable outlines and advances. Lookup-specific mark skipping, hint interpolation and custom variable axes on platform-shaped runs remain limited. Set `ctx.lang` explicitly for locale-sensitive text.
- **Script layout and emoji.** Separate [layout tests](../packages/bediz/test/complex-text.test.ts) cover Arabic joining and marks, bidirectional runs with digits and Latin letters, and Devanagari conjuncts and vowel placement. [Emoji tests](../packages/bediz/test/emoji.test.ts) check color, joined sequences, flags, spacing, opacity and scaling. Glyph clusters, metrics and antialiasing depend on the font and platform.
- **Fonts and caches.** [Font tests](../packages/bediz/test/fonts.test.ts) cover shared registrations, aliases, removals and system font metadata. The serialized registry has a 256 MiB process limit. System font discovery reads metadata on demand and keeps installed fonts outside that budget. On the test Mac all 379 families and 788 style records matched, including their order. `clearAllCache()` preserves registered fonts and outstanding encodes.
- **Images.** Local fixtures exercise byte buffers, shared memory, data URLs, readable streams and existing images. [Image tests](../packages/bediz/test/image-data.test.ts) cover HTTP headers and redirects on loopback. Bediz accepts the documented `Image` constructor options object even though the reference runtime rejects it. [JPEG tests](../packages/bediz/test/jpeg-orientation.test.ts) check all eight EXIF orientations at full and reduced sizes. [ICO tests](../packages/bediz/test/ico.test.ts) cover PNG and Windows bitmap entries, size selection and malformed directory offsets.
- **Encoding.** The audit checks six text fields and 144 dpi density in PNG and JPEG through `encode`, `encodeSync` and `toBuffer`. The [metadata tests](../packages/bediz/test/metadata.test.ts) also check Unicode and chunk structure. A multi-band PNG probe checks rows across scanline boundaries. [Stream tests](../packages/bediz/test/stream.test.ts) compare decoded PNG, JPEG and WebP pixels, interleave reads and cancel pending work.

## Reproduce

Use an existing [Node build](build.md#node-package) with the development dependencies installed. Run the audits from the repository root. These commands reuse the existing build.

The Linux run used HarfBuzz, FriBidi and DejaVu Sans. We also registered two temporary font fixtures, `NotoSansDevanagari-Regular.ttf` and `NotoColorEmoji.ttf`. Set `BEDIZ_TEST_FONT_DIR` to the directory containing those files if they are outside `/usr/share/fonts/truetype/noto`. Tests that require a missing font are skipped.

```sh
npm run audit:canvas -- --strict
npm run audit:quality
npm run audit:deep
npm run audit:deep -- --case=interior/Xor
```

The quality runner writes `out/compatibility-quality.json` without loading the reference engine. Run `npm run audit:quality -- --strict` to fail on a broken functional check. All 14 checks passed on both hosts and the extracted macOS package.

The [deep runner](../bench/compat/deep/index.mjs) writes all results to `out/compatibility-deep.json`. Use `--case=` with a case prefix to replay a group or seed. Filtered runs write `out/compatibility-deep-subset.json` and preserve the full report. Add `--strict` to fail on any difference. The current full deep comparison fails that check.

The [API runner](../bench/compat/index.mjs) writes `out/compatibility.json` with inventories, signatures, diagnostics and each probe's expected and actual values. Use `npm run audit:canvas -- --strict` to fail on any missing export, missing member, incompatible signature or mismatched probe.

The [compiler checks](../bench/compat/consumers.mjs) keep objects such as canvases, PDF page contexts and paths local to each package. They test an import change. Passing native objects between engines is outside the contract. The [behavior checks](../bench/compat/behavior.mjs) compare selected results and exception names for both entries.
