# Bediz benchmarks

We ran 41 raster workloads and three SVG export cases on each host using the same [Bediz 0.0.1 archive](#measured-build). Each chart shows median throughput relative to `@napi-rs/canvas` (1×). The bars scale independently within each row. We calculate ratios before rounding.

[Drawing and export](#operation-benchmarks) · [Real-world scenarios](#scenario-benchmarks) · [CPU and memory](#reading-resource-measurements) · [Reproduce the measurements](#reproduce-the-measurements)

| Host | All rates and raw trials | CPU, memory and size | Rendered samples |
| --- | --- | --- | --- |
| Apple M4 | [41 results](docs/benchmarks/m4/README.md) | [CSV](docs/benchmarks/m4/metrics.csv) | [Gallery](docs/benchmarks/m4/outputs/README.md) |
| Hetzner Linux x64 | [41 results](docs/benchmarks/linux/README.md) | [CSV](docs/benchmarks/linux/metrics.csv) | [Gallery](docs/benchmarks/linux/outputs/README.md) |

## Measured build

Node.js 24.15.0, Blood 0.0.22, CPU rendering, one request in flight. We ran the packages in separate processes and rotated their order. No GPU, CPU pinning or clock pinning. A library can use internal threads. The Hetzner VM shares hardware, so small changes between runs can reflect host load.

| Host | OS and architecture | Cairo / Pango | libavif / libwebp |
| --- | --- | --- | --- |
| Apple M4 | macOS 27.3 arm64 | 1.18.6 / 1.59.0 | 1.4.2 / 1.6.0 |
| Hetzner, 2 vCPUs, Intel Xeon Skylake | Ubuntu 24.04 x64 | 1.16.0 / 1.48.0 | 1.0.4 / 1.3.2 |

We benchmarked Bediz 0.0.1 before adding the npm scope [`@code-a-man/bediz`](https://www.npmjs.com/package/@code-a-man/bediz/v/0.0.1). Only the name in `package.json` and the package README changed. The other 137 files, including both native modules and all JavaScript, match byte for byte.

- Measured archive SHA-256 `214fa96e2cdadda1a4b7be91f953ddf4d11409e01c12fc411acb2f9bcc3ea774`
- Published archive SHA-256 `31c79ea1ea3d84fed0f5b8e2d9280e747378b7fa2336b48b06fb7f20ad0cb01a`

We installed [`@napi-rs/canvas` 1.2.1](https://github.com/Brooooooklyn/canvas/tree/040880ce4d72e7353319657d816536878fd478f8) and [`canvas` 3.2.5](https://github.com/Automattic/node-canvas/tree/bac0df616a4f55d7c6509406d2de7edefcb1eb82) from npm. The source links refer to their release commits. The [compatibility tests](COMPATIBILITY.md#upstream-results) use a separate upstream revision.

## What each package runs

| npm package | Drawing | Text | PNG output |
| --- | --- | --- | --- |
| `@code-a-man/bediz` | [Blood CPU rasterizer](src/raster/) | [Bediz OpenType reader and glyph cache](src/text/) | [Blood PNG filtering and encoding](src/codecs/png.blood) |
| `@napi-rs/canvas` | [Rust Node-API binding](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/Cargo.toml) and a [Skia raster surface](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/skia-c/skia_c.cpp#L155-L168) | [HarfBuzz shaping](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/skia-c/shaper.cpp#L731) and the default [portable FreeType renderer](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/README.md#text-rendering) | [SkPngEncoder](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/skia-c/skia_c.cpp#L3793-L3796) |
| `canvas` (node-canvas) | [Cairo](https://github.com/Automattic/node-canvas/blob/bac0df616a4f55d7c6509406d2de7edefcb1eb82/src/backend/ImageBackend.cc) | [Pango](https://github.com/Automattic/node-canvas/blob/bac0df616a4f55d7c6509406d2de7edefcb1eb82/src/CanvasRenderingContext2d.cc#L2649-L2654) | [libpng](https://github.com/Automattic/node-canvas/blob/bac0df616a4f55d7c6509406d2de7edefcb1eb82/src/PNG.h#L161-L163) |

The harness loads `@napi-rs/canvas` from its main entry. Its optional node-canvas compatibility entry and the independent `skia-canvas` package are outside this comparison.

## Operation benchmarks

Each row scales to its highest rate. The charts show selected workloads from the full tables above. Throughput includes JavaScript, native calls, drawing and any requested encoding. For example, the conic gradient measurement includes writing the PNG.

![Apple M4 operations per second](docs/assets/throughput.svg)

![Linux x64 operations per second](docs/assets/throughput-linux.svg)

| Test | Timed work per process | Output check |
| --- | --- | --- |
| [RGBA](bench/rgba.mjs) | 120 read, edit and write cycles on a 960 × 320 opaque canvas after 20 warmups | All three final pixel hashes must match. |
| [Gradients and paths](bench/paint.mjs) | 60 frames after 10 warmups, 640 × 256 | Compare all four channels over 17 inputs. |
| [Shadows and CSS filters](bench/shadow.mjs) | 100 frames after 12 warmups, 400 × 160 | Compare premultiplied channels on 16 variants. The filter combines grayscale, contrast and optional blur. |
| [AVIF and WebP](bench/codec-node.mjs) | Import 320 × 240 RGBA with an alpha ramp and encode 12 frames after two warmups | Decode with both packages and compare against the premultiplied source. AVIF requests 4:4:4, speed 8 and one thread. |
| [Export](bench/image/export.mjs) | Import the same opaque image on each host and encode 50 frames after four warmups, or 10 for GIF and WebP | Decode with napi-rs. PNG and lossless WebP must reproduce the input exactly. |

Drawing workloads above use PNG level 1 without filtering. The export test also measures each package’s default PNG settings. The same quality number can yield different file sizes and visual errors. Check the per-codec error data before choosing a setting. The harness omits `canvas` 3.2.5 for conic gradients, CSS filters and AVIF, WebP and GIF encoding.

### SVG export

The [SVG harness](bench/documents/svg-export.mjs) measures document creation and serialization separately from the 41 raster workloads. Each case uses four rounds with 30 warmups per process. It draws a clipped dashed curve, a repeated pattern or four image crops. After timing, it renders the SVG with resvg and compares the pixels with the same engine’s canvas. Select a host for the raw trials, CPU time, peak RSS, file size and pixel errors.

| Host | Workload | Bediz SVG/s | @napi-rs/canvas SVG/s | Relative rate |
| --- | --- | ---: | ---: | ---: |
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Geometry | 89,645 | 10,587.5 | 8.47× |
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Pattern | 25,531 | 7,092 | 3.60× |
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Image crops | 3,045 | 353.5 | 8.61× |
| [Linux x64](docs/benchmarks/linux/svg-export.json) | Geometry | 15,068 | 1,447 | 10.41× |
| [Linux x64](docs/benchmarks/linux/svg-export.json) | Pattern | 4,657.5 | 1,247 | 3.73× |
| [Linux x64](docs/benchmarks/linux/svg-export.json) | Image crops | 639.5 | 76 | 8.41× |

## Scenario benchmarks

![Apple M4 scenario throughput](docs/assets/scenarios.svg)

![Linux x64 scenario throughput](docs/assets/scenarios-linux.svg)

### Report charts, watermarks and thumbnails

The [scenario harness](bench/jobs.mjs) registers Space Grotesk Bold, warms up five times and times 30 sequential requests. Each request creates a fresh canvas. The PNG run uses level 6 with all row filters.

- **Report chart** draws two 168-point time series, axes, weekday labels and a legend at 1200 × 630.
- **Watermark** decodes a chart from memory and adds a translucent label at full size.
- **Thumbnail** decodes the same chart and scales it to 400 × 210 with each package’s default image smoothing.

The latter two jobs use a shared input generated by napi-rs on each host. For PNG, the harness checks dimensions and opacity and measures mean absolute error (MAE) against Bediz on a 0–255 scale. See the [M4 pixel checks](docs/benchmarks/m4/jobs.json) and [Linux pixel checks](docs/benchmarks/linux/jobs.json).

### JPEG, WebP and AVIF

![Apple M4 JPEG, WebP and AVIF throughput](docs/assets/formats.svg)

![Linux x64 JPEG, WebP and AVIF throughput](docs/assets/formats-linux.svg)

The same three jobs run at quality 85 for all three formats. AVIF uses 4:4:4 chroma, speed 8 and one thread. The JPEG adapter passes 0.85 to `canvas`. `canvas` supports only JPEG in this group. The timer includes drawing, any input decoding and synchronous encoding to memory. The source stays PNG across runs.

After timing, napi-rs decodes each output. We check dimensions and opacity, then compare RGB against **the same package’s PNG** to isolate compression error from differences in fonts and rasterization. The CSV columns `mae` and `psnr` report mean absolute error on a 0–255 scale and peak signal-to-noise ratio in dB for these nine jobs. Equal quality settings can produce different file sizes and errors.

[Apple M4 JPEG](docs/benchmarks/m4/jobs-jpeg.json) · [Apple M4 WebP](docs/benchmarks/m4/jobs-webp.json) · [Apple M4 AVIF](docs/benchmarks/m4/jobs-avif.json) · [Linux JPEG](docs/benchmarks/linux/jobs-jpeg.json) · [Linux WebP](docs/benchmarks/linux/jobs-webp.json) · [Linux AVIF](docs/benchmarks/linux/jobs-avif.json)

### Profile card

Ten profiles share a pre-rendered background. Each request creates a 960 × 320 canvas, decodes a 152 × 152 avatar from memory, clips it to a circle, draws five labels and a progress bar, then encodes a PNG synchronously or asynchronously. All three use the same drawing function and Space Grotesk Bold file. The [adapter](bench/engines.mjs) calls `encodeSync('png', options)` on Bediz and `@napi-rs/canvas`, and `toBuffer('image/png', options)` on `canvas`. The row filter masks are 248 for all and 8 for none. Both [Skia’s PNG options](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/skia-c/skia_c.cpp#L1240-L1249) and [node-canvas’s libpng calls](https://github.com/Automattic/node-canvas/blob/bac0df616a4f55d7c6509406d2de7edefcb1eb82/src/PNG.h#L161-L163) receive the requested compression level and filter mask.

The [profile harness](bench/profile.mjs) warms up with ten cards, then times 300. It checks all ten profiles for consistent decoded pixels across compression levels, rounds and synchronous versus asynchronous calls. Network and disk I/O are outside the timer. The pixel comparisons record the percentage of changed pixels and the percentage with a difference greater than 32 in any channel.

## Reading resource measurements

For each workload we compare the median CPU time and peak resident memory (RSS) of the two processes. Each workload counts once. Ties are excluded from the lower and higher counts.

| Host | Reference | Lower CPU time | Lower peak RSS | Equal peak RSS | Higher peak RSS |
| --- | --- | ---: | ---: | ---: | ---: |
| Apple M4 | @napi-rs/canvas | 40/41 | 41/41 | 0 | 0 |
| Apple M4 | canvas | 23/25 | 22/25 | 0 | 3 |
| Linux x64 | @napi-rs/canvas | 39/41 | 32/41 | 3 | 6 |
| Linux x64 | canvas | 24/25 | 16/25 | 3 | 6 |

For the Linux PNG thumbnail, Bediz used 10.31 ms of CPU time per image and peaked at 177.9 MiB. The same job with napi-rs used 25.77 ms per image and peaked at 150.7 MiB. These are process peaks, including Node.js and the loaded libraries. CPU time measures work across threads. Elapsed time and CPU utilization are separate metrics.

[Apple M4 resource data](docs/benchmarks/m4/metrics.csv) · [Linux resource data](docs/benchmarks/linux/metrics.csv)

The CSV files report median values per metric. The minimum and maximum rates show the range across processes. Each test uses five rounds except the four-round alpha-ramp codec test, which averages the two middle values. Profile rates are truncated to whole images per second and paint rates are rounded to whole images per second by their harnesses.

- CPU time is in milliseconds. The `cpu_scope` column identifies whole-process, timed batch and single-image values. Whole-process values include setup and warmup.
- Peak RSS covers the process. On Linux, a spawned process can inherit a high-water mark from the test driver. It includes other allocations in the process.
- Bytes are encoded output size. Profiles average ten samples, shadows and filters average timed outputs, and paint reports the last frame. A blank field means the harness did not collect that metric.

## Reproduce the measurements

Follow the [build guide](docs/build.md) and run `npm ci` in the repository root for a development run. To reproduce the published comparison, copy `assets/` and `bench/` to a fresh directory outside this checkout and run `npm init -y` there. Install the [published build](#measured-build) under the local alias `bediz` used by the benchmark scripts.

```sh
npm install bediz@npm:@code-a-man/bediz@0.0.1 @napi-rs/canvas@1.2.1 canvas@3.2.5 pngjs@7.0.0 opentype.js@1.3.4 @resvg/resvg-js@2.6.2
```

Check that all three native modules load before timing. If npm skipped the canvas install script, run `npm rebuild canvas --ignore-scripts=false` in the benchmark directory. The profile harness also needs `/usr/bin/time`. Run these commands in order. JPEG, WebP and AVIF jobs use the source and reference PNGs from the first command. The asynchronous profile test reads PNGs from the synchronous run.

```sh
node bench/jobs.mjs
node bench/jobs.mjs jpeg
node bench/jobs.mjs webp
node bench/jobs.mjs avif
node bench/prepare.mjs
node bench/profile.mjs --node
node bench/profile.mjs --async
node bench/rgba.mjs
node bench/paint.mjs
node bench/shadow.mjs
node bench/shadow.mjs --filter
node bench/codec-node.mjs
node bench/image/export.mjs
node bench/documents/svg-export.mjs
```

Runs write JSON and samples to `out/`. For each host, copy the twelve raster result files and `svg-export.json` to `docs/benchmarks/m4/` or `docs/benchmarks/linux/` and the gallery samples into its `outputs/` directory. From the repository root, run [`node bench/chart.mjs`](bench/chart.mjs) to rebuild both rate tables, CSV files and all six charts. Update the archive digest and resource counts from the same run.
