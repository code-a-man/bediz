# Benchmarks and reference checks

From the repository root, run `npm ci` and [build the Node package](../docs/build.md#node-package). If the Cairo module is missing after installation, run `npm rebuild canvas --ignore-scripts=false`. Run `npm run bench` to measure the local build. Results go to `out/`. Run `npm run bench:charts` to regenerate charts from the published measurements in `docs/benchmarks/`.

## Variable-input suite

Run `npm run bench` from the repository root with the Node package built. The 44 website workloads share one protocol across all three versions. Use one fresh output directory per version and the same harness files on each host. Run one package at a time. This is warm-process throughput. Setup, font registration, generating inputs and reading files are outside the throughput timer. No network requests are timed. Engines may reuse internal resources such as glyphs and buffers.

| Workload | Warmup | Timed requests per round | What changes |
| --- | ---: | ---: | --- |
| Report, watermark, thumbnail | 5 | 30 | Shift the data points in both chart series. Use the corresponding prebuilt PNGs for watermarking and resizing. |
| Node profiles, sync and async | 10 | 300 | Vary name, rank, level, XP and avatar tint. Reuse the backdrop. Include avatar loading from memory, card drawing and PNG encoding. |
| RGBA read and write | 20 | 120 | Read the current canvas, change a different 64 × 32 tile and write it back. No timed file output. |
| Gradients and paths | 10 | 60 | Change gradient parameters or path rotation. |
| Shadow and CSS filter | 12 | 100 | Change the width of the foreground bar. |
| AVIF and WebP quality | 2 | 12 | Shift the RGBA image vertically before importing and encoding it. |
| Image export | 4 | 10 or 50 | Import different RGBA profile cards and encode them. GIF and WebP use 10 timed inputs. |
| SVG export | 30 | 2,000, 400 or 120 | Vary the bar geometry and translation. The pattern and crop cases reuse a tile and a portrait. |

The same deterministic sequences run again for each engine and round. Each round checks distinct encoded files after timing. The RGBA harness checks the edits and compares the final pixel hash across all three engines. Distinct bytes alone do not prove pixel accuracy. Separate pixel and quality checks operate on samples. The profile and effect galleries include warmup examples. File sizes use the mean of timed outputs per round. Throughput and size use the median of five rounds, or the middle pair of four for SVG and codec quality. Whole-process CPU and peak RSS may include verification and retained buffers.

The [0.0.3 throughput report](../BENCHMARK.md#png-throughput) uses the Bediz-only child commands from this suite. We ran four rounds on each host, including the four codec-quality cases. The full multi-engine suite above uses its own round counts. The report excludes cross-engine comparisons and reports all four measured rates per workload.

Historical 0.0.2 reports used a different protocol with repeated inputs. Keep those measurements separate from this suite.

For historical results, see the [benchmark protocol](../BENCHMARK.md) for the [operation benchmarks](../BENCHMARK.md#operation-benchmarks) and [scenario benchmarks](../BENCHMARK.md#scenario-benchmarks). The [Apple M4](../docs/benchmarks/m4/README.md) and [Linux x64](../docs/benchmarks/linux/README.md) results link to raw measurements, resource usage and sample files from each package. The [upstream adapter](upstream.mjs) uses a separate [compatibility setup](../COMPATIBILITY.md#reproduce-a-suite).

| Directory | Experiments |
| --- | --- |
| [raster](raster/) | Path bounds, strokes, blends, masks, line charts and coverage |
| [image](image/) | Scaling, pixel formats, patterns, filters, color conversion and codecs |
| [text](text/) | Font metrics, WOFF reconstruction, variable font instances and spacing |
| [documents](documents/) | SVG geometry, text, raster sizing and PDF extraction |

The optional reference checks use fixtures from [tiny-skia](https://github.com/linebender/tiny-skia) at revision `3f723f6` under `others/tiny-skia/` and the [upstream Canvas test suite](../COMPATIBILITY.md#reproduce-a-suite) under `others/napi-rs-canvas/`. The release benchmarks do not require either checkout.

For independent font checks, install the upstream font fixtures and build the Node package first. These two commands use FontTools outside the production runtime.

```sh
uv run --with fonttools --with brotli python bench/text/woff-reference.py
uv run --with fonttools python bench/text/variation-reference.py
```

## Text readback

Run `BEDIZ_CHECK_RATIO=1 node bench/text/rgba.mjs` to compare round and miter
strokes, fills, changing labels, several writing systems and emoji against
`@napi-rs/canvas`. Each sample starts with a fresh 1080 × 400 canvas. The timed
section includes drawing and the full RGBA read. The check compares the
medians of five fresh-process runs per engine, using the last 45 of 56 frames
in each run. A duration above 1.10 times the reference fails the check. The
first frame and first eight frames are reported separately. Override the
Linux font paths with the `BEDIZ_FONT_*` variables in the script.

Set `BEDIZ_CHECK_FIRST=1` to enforce the same limit on first-frame duration.
For diagnostics, `BEDIZ_TEXT_PHASES=1` records first-frame stage timings and
the elapsed time from module import through readback. Import, registration,
canvas creation and style setup are outside `firstMs`. The draw calls in Bediz
record commands, so `readMs` includes replay and rasterization. Compare the
combined duration across engines. Each reported median is independent.

For a wider screening run, use
`node bench/text/languages.mjs samples.json results.jsonl [previous/index.cjs]`.
The input is a JSON array with one record per sample, for example

```json
[
  { "id": "ar_Arab", "font": "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "text": "اللغة العربية", "rtl": true }
]
```

Use a new output file for each run. Each sample has its own process. The
screen takes the median of 15 frames after 8 warmups, alternating engine order
between samples. Short samples can repeat. The optional module compares the
first and last frames byte for byte with an earlier Bediz build. Check the
font's glyph coverage independently. Width and pixel checks cannot establish
that shaping is correct. Confirm outliers with repeated measurements.

For example, run the following command with IDs from the sample file.
It appends one result per ID with all five pairs of timings. Each engine
runs in a separate process, alternating the order between rounds. The
duration ratio compares the two medians. The same 8 warmups and 15 timed
frames are used as in the screening run.

```sh
BEDIZ_CHECK_RATIO=1 node bench/text/languages.mjs cases.json verify.jsonl --verify ar_Arab hi_Deva
```

Run `node bench/text/mask-reuse.mjs` to check two assumptions behind glyph
mask reuse. For each engine, `split` counts changed pixels when a fixed-pitch
Japanese label is drawn one glyph at a time. Each `shifted` pair gives a
horizontal offset in pixels and the number of pixels that changed from the
unshifted line. The probe requires IPA Gothic or a compatible fixed-pitch
face via `BEDIZ_FONT_JA`. Matching advances alone do not guarantee matching
coverage when adjacent strokes overlap.

The [napi-rs 1.2.1 text renderer](https://github.com/Brooooooklyn/canvas/blob/v1.2.1/skia-c/text.cpp#L513-L533)
can reuse a positioned text blob. In its pinned Skia revision the
[CPU mask path](https://github.com/google/skia/blob/37e919d8669ebe4a8912dcef03db14b9b55f70c7/src/core/SkGlyphRunPainter.cpp#L121-L153)
looks up glyphs by ID and rounded subpixel position. Earlier Bediz builds
combined the coverage of adjacent outlines before blending. The probe
shows where splitting a line or rounding positions affects existing images.

The browser renderer uses per-glyph A8 masks for supported solid fills and
round strokes. It keeps unrounded advances, rounds horizontal positions to
quarter pixels and aligns the baseline to a pixel. The cache key includes
the glyph ID, phase, size and stroke width. Other effects and transforms can
use the path renderer. This changes antialiasing and the way overlapping
outlines blend compared with earlier Bediz builds. With a reference module,
`languages.mjs` also reports changed pixel counts and the union of visible
pixels for the first and last frame in `changes`.
