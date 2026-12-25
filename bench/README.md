# Benchmarks and reference checks

From the repository root, run `npm ci` and [build the Node package](../docs/build.md#node-package). If the Cairo module is missing after installation, run `npm rebuild canvas --ignore-scripts=false`. Run `npm run bench` to measure the local build. Results go to `out/`. Run `npm run bench:charts` to regenerate charts from the published measurements in `docs/benchmarks/`.

Start with the [benchmark protocol](../BENCHMARK.md) for the [operation benchmarks](../BENCHMARK.md#operation-benchmarks) and [scenario benchmarks](../BENCHMARK.md#scenario-benchmarks). The [Apple M4](../docs/benchmarks/m4/README.md) and [Linux x64](../docs/benchmarks/linux/README.md) results link to raw measurements, resource usage and sample files from each package. The [upstream adapter](upstream.mjs) uses a separate [compatibility setup](../COMPATIBILITY.md#reproduce-a-suite).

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
