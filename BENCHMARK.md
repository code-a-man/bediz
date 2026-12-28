# Bediz 0.0.3 benchmarks

The [variable-input suite](bench/README.md#variable-input-suite) covers 41 raster workloads and three SVG workloads. Each timed batch changes the inputs. The full tables include all four rounds and the median for each workload.

- [Apple M4, macOS arm64, Node.js 24.15.0](docs/benchmarks/0.0.3/m4.csv)
- [Hetzner Linux x64, two shared vCPUs, Node.js 24.21.0](docs/benchmarks/0.0.3/linux.csv)

## PNG throughput

Median images per second for the 0.0.3 release candidate, built with Blood 0.0.22 on 28 December 2026. Report, watermark and thumbnail use PNG level 6.

| Workload | Apple M4 | Linux x64 |
| --- | ---: | ---: |
| Report chart | 454.2 | 92.0 |
| Watermark | 383.7 | 71.6 |
| Thumbnail | 736.6 | 165.9 |
| Profile card · PNG 6 | 673.5 | 122.0 |
| Profile card · PNG 1 | 1,088.0 | 187.5 |
| Async profile · PNG 6 | 663.0 | 93.5 |
| Async profile · PNG 1 | 1,056.5 | 125.0 |

Each round starts a new Node process per workload. The SVG workloads share a process. Each process handles one request at a time. The rates include rendering and encoding for the PNG cases above. They exclude process startup, input preparation and warmup. The profile tests vary the name, rank, level, XP and avatar while keeping the background and font available. A batch with repeated encoded output fails validation.

First use can take longer, especially when an application loads a large system font. The historical report below uses a different protocol. Run both versions with the same inputs and harness to measure a speedup.

## Historical report for 0.0.2

This historical report includes repeated inputs. The current [variable-input suite](bench/README.md#variable-input-suite) changes the input for every timed request. Use the matching version of the harness when reproducing these older results.

We measured 41 raster workloads on each host. Bediz had higher median throughput than `@napi-rs/canvas` in 81 of 82 comparisons. The measured ranges overlapped in 4 comparisons.

| Host | Faster than napi-rs | All 41 vs napi-rs | PNG scenarios vs napi-rs | Faster than canvas |
| --- | ---: | ---: | ---: | ---: |
| Apple M4 | 41/41 | 3.10× | 5.01× | 24/25 |
| Hetzner Linux x64 | 40/41 | 3.11× | 5.75× | 24/25 |

The ratios are geometric means of per-workload median rates. The PNG subset includes report charts, watermarks, thumbnails and synchronous and asynchronous profile cards at compression level 6. Each chart uses napi-rs as 1× and scales bars independently within each row. SVG export and AVIF decoding are measured separately.

[Drawing and export](#operation-benchmarks) · [Real-world scenarios](#scenario-benchmarks) · [CPU and memory](#reading-resource-measurements) · [Reproduce the measurements](#reproduce-the-measurements)

| Host | All rates and raw trials | CPU, memory and size | Rendered samples |
| --- | --- | --- | --- |
| Apple M4 | [41 results](docs/benchmarks/m4/README.md) | [CSV](docs/benchmarks/m4/metrics.csv) | [Gallery](docs/benchmarks/m4/outputs/README.md) |
| Hetzner Linux x64 | [41 results](docs/benchmarks/linux/README.md) | [CSV](docs/benchmarks/linux/metrics.csv) | [Gallery](docs/benchmarks/linux/outputs/README.md) |

## Measured build

Node.js 24.15.0, Blood 0.0.22, CPU rendering, one request in flight. We ran the packages in separate processes and rotated their order. No GPU, CPU pinning or clock pinning. A library can use internal threads. The Hetzner VM shares hardware, so small changes between runs can reflect host load.

| Host | OS and architecture | Cairo / Pango |
| --- | --- | --- |
| Apple M4 | macOS 27.3 arm64 | 1.18.6 / 1.59.0 |
| Hetzner, 2 vCPUs, Intel Xeon Skylake | Ubuntu 24.04 x64 | 1.16.0 / 1.48.0 |

We measured the 0.0.2 release candidate on 26 December 2026 (UTC). After updating ImageData storage, we reran RGBA read and write, codec quality and image export with the packaged build on both hosts. The remaining measurements are from the preceding run with the same native modules. The Linux x64 build targets x86-64-v3 and links against glibc on Debian 12. Bediz links libavif 1.4.2 and libaom 3.15.3 statically.

<details>
<summary>SHA-256 of the measured native modules</summary>

```text
7dbf115cd3bf6d8d8c2b86f01b0e30af6b3348df4a4d0e8c9ac1379451f7dc47  bediz.darwin-arm64.node
a6aebcb59286e41e97b73f83268e650b94d0d6849e80cfdde67b9d963761cd9c  bediz.linux-x64.node
```

</details>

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
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Geometry | 77,994 | 9,721.5 | 8.02× |
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Pattern | 23,238.5 | 6,910 | 3.36× |
| [Apple M4](docs/benchmarks/m4/svg-export.json) | Image crops | 3,249 | 311.5 | 10.43× |
| [Hetzner Linux x64](docs/benchmarks/linux/svg-export.json) | Geometry | 13,519.5 | 1,405 | 9.62× |
| [Hetzner Linux x64](docs/benchmarks/linux/svg-export.json) | Pattern | 4,792.5 | 1,107 | 4.33× |
| [Hetzner Linux x64](docs/benchmarks/linux/svg-export.json) | Image crops | 718.5 | 79 | 9.09× |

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

On Linux, Bediz processed the three WebP jobs at 3.13–4.82× the napi-rs rate. Its files were 18–34% larger and had higher mean absolute RGB error at quality 85. The [Linux CSV](docs/benchmarks/linux/metrics.csv) lists both measurements.

![Apple M4 JPEG, WebP and AVIF throughput](docs/assets/formats.svg)

![Linux x64 JPEG, WebP and AVIF throughput](docs/assets/formats-linux.svg)

The same three jobs run at quality 85 for all three formats. AVIF uses 4:4:4 chroma, speed 8 and one thread. The JPEG adapter passes 0.85 to `canvas`. `canvas` supports only JPEG in this group. The timer includes drawing, any input decoding and synchronous encoding to memory. The source stays PNG across runs.

After timing, napi-rs decodes each output. We check dimensions and opacity, then compare RGB against **the same package’s PNG** to isolate compression error from differences in fonts and rasterization. The CSV columns `mae` and `psnr` report mean absolute error on a 0–255 scale and peak signal-to-noise ratio in dB for these nine jobs. Equal quality settings can produce different file sizes and errors.

[Apple M4 JPEG](docs/benchmarks/m4/jobs-jpeg.json) · [Apple M4 WebP](docs/benchmarks/m4/jobs-webp.json) · [Apple M4 AVIF](docs/benchmarks/m4/jobs-avif.json) · [Linux JPEG](docs/benchmarks/linux/jobs-jpeg.json) · [Linux WebP](docs/benchmarks/linux/jobs-webp.json) · [Linux AVIF](docs/benchmarks/linux/jobs-avif.json)

### AVIF decoding

The [decoder harness](bench/image/avif-decode.mjs) checks 320 pixel comparisons across both encoders on each host. All passed. For timing, both readers decode the same 320 × 240 napi-rs image and draw it on a fresh canvas. Each of six rounds uses six warmups and 75 timed frames.

| Host | Chroma | Bediz images/s | @napi-rs/canvas images/s | Relative rate |
| --- | --- | ---: | ---: | ---: |
| [Apple M4](docs/benchmarks/m4/avif-decode.json) | 4:4:4 | 397.1 | 405.9 | 0.98× |
| [Apple M4](docs/benchmarks/m4/avif-decode.json) | 4:2:0 | 484.6 | 476.1 | 1.02× |
| [Hetzner Linux x64](docs/benchmarks/linux/avif-decode.json) | 4:4:4 | 74.4 | 67.7 | 1.10× |
| [Hetzner Linux x64](docs/benchmarks/linux/avif-decode.json) | 4:2:0 | 81.1 | 72.5 | 1.12× |

### Profile card

Ten profiles share a pre-rendered background. Each request creates a 960 × 320 canvas, decodes a 152 × 152 avatar from memory, clips it to a circle, draws five labels and a progress bar, then encodes a PNG synchronously or asynchronously. All three use the same drawing function and Space Grotesk Bold file. The [adapter](bench/engines.mjs) calls `encodeSync('png', options)` on Bediz and `@napi-rs/canvas`, and `toBuffer('image/png', options)` on `canvas`. The row filter masks are 248 for all and 8 for none. Both [Skia’s PNG options](https://github.com/Brooooooklyn/canvas/blob/040880ce4d72e7353319657d816536878fd478f8/skia-c/skia_c.cpp#L1240-L1249) and [node-canvas’s libpng calls](https://github.com/Automattic/node-canvas/blob/bac0df616a4f55d7c6509406d2de7edefcb1eb82/src/PNG.h#L161-L163) receive the requested compression level and filter mask.

The [profile harness](bench/profile.mjs) warms up with ten cards, then times 300. It checks all ten profiles for consistent decoded pixels across compression levels, rounds and synchronous versus asynchronous calls. Network and disk I/O are outside the timer. The pixel comparisons record the percentage of changed pixels and the percentage with a difference greater than 32 in any channel.

## Reading resource measurements

For each workload we compare the median CPU time and peak resident memory (RSS) of the two processes. Each workload counts once. Ties are excluded from the lower and higher counts.

| Host | Reference | Lower CPU time | Lower peak RSS | Equal peak RSS | Higher peak RSS |
| --- | --- | ---: | ---: | ---: | ---: |
| Apple M4 | @napi-rs/canvas | 41/41 | 41/41 | 0 | 0 |
| Apple M4 | canvas | 23/25 | 24/25 | 0 | 1 |
| Hetzner Linux x64 | @napi-rs/canvas | 40/41 | 34/41 | 5 | 2 |
| Hetzner Linux x64 | canvas | 24/25 | 14/25 | 4 | 7 |

For a Linux PNG thumbnail, Bediz used 5.31 ms of CPU time per image and peaked at 91.0 MiB. The same job with napi-rs used 28.31 ms per image and peaked at 150.2 MiB.

[Apple M4 resource data](docs/benchmarks/m4/metrics.csv) · [Linux resource data](docs/benchmarks/linux/metrics.csv)

The CSV files report median values per metric. The minimum and maximum rates show the range across processes. Each test uses five rounds except the four-round alpha-ramp codec test, which averages the two middle values. Profile rates are truncated to whole images per second and paint rates are rounded to whole images per second by their harnesses.

- CPU time is in milliseconds. The `cpu_scope` column identifies whole-process, timed batch and single-image values. Whole-process values include setup and warmup.
- Peak RSS covers the process. On Linux, a spawned process can inherit a high-water mark from the test driver. It includes other allocations in the process.
- Bytes are encoded output size. Profiles average ten samples, shadows and filters average timed outputs, and paint reports the last frame. A blank field means the harness did not collect that metric.

## Reproduce the measurements

Follow the [Node build guide](docs/build.md#node-package). Run the following commands from the repository root using Node.js 24.15.0. The profile harness requires `/usr/bin/time`. If npm skipped the Cairo install script, run `npm rebuild canvas --ignore-scripts=false` after installing dependencies.

```sh
npm ci
npm run bench
node bench/image/avif-decode.mjs
```

The [runner](bench/run.mjs) executes the raster and SVG workloads sequentially. It generates shared PNG inputs before encoding other formats, then checks the asynchronous profile output against the synchronous run.

Results and samples go to `out/`. To refresh the published tables, replace the twelve raster JSON files, `svg-export.json`, `avif-decode.json` and the corresponding gallery samples in each host directory. Run `npm run bench:charts` to regenerate the two rate tables, CSV files and six charts. Update the summaries and module hashes above from the same runs.
