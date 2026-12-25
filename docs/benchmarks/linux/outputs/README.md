# Benchmark outputs on Hetzner Linux x64

Open any sample to view the original file from the [benchmark build](../../../../BENCHMARK.md#measured-build). The [full results](../README.md) include every timed configuration and link to individual rounds.

[Benchmark protocol](../../../../BENCHMARK.md) · [Scenario outputs](#scenario-outputs) · [JPEG, WebP and AVIF](#jpeg-webp-and-avif-outputs) · [Operation outputs](#operation-outputs)

## Scenario outputs

The watermark and thumbnail jobs use the [same input](report-napi.png). Each profile row shows the first of ten profiles. Both PNG settings decode to identical pixels within a package.

| Workload | Bediz | @napi-rs/canvas 1.2.1 | canvas 3.2.5 |
| --- | --- | --- | --- |
| Report chart | [![Report chart from Bediz](report-bediz.png)](report-bediz.png) | [![Report chart from @napi-rs/canvas](report-napi.png)](report-napi.png) | [![Report chart from canvas](report-canvas.png)](report-canvas.png) |
| Watermark | [![Watermark from Bediz](watermark-bediz.png)](watermark-bediz.png) | [![Watermark from @napi-rs/canvas](watermark-napi.png)](watermark-napi.png) | [![Watermark from canvas](watermark-canvas.png)](watermark-canvas.png) |
| Thumbnail | [![Thumbnail from Bediz](thumbnail-bediz.png)](thumbnail-bediz.png) | [![Thumbnail from @napi-rs/canvas](thumbnail-napi.png)](thumbnail-napi.png) | [![Thumbnail from canvas](thumbnail-canvas.png)](thumbnail-canvas.png) |
| Profile card · PNG 6 | [![Profile card · PNG 6 from Bediz](profile-png6-bediz.png)](profile-png6-bediz.png) | [![Profile card · PNG 6 from @napi-rs/canvas](profile-png6-napi.png)](profile-png6-napi.png) | [![Profile card · PNG 6 from canvas](profile-png6-canvas.png)](profile-png6-canvas.png) |
| Profile card · PNG 1 | [![Profile card · PNG 1 from Bediz](profile-png1-bediz.png)](profile-png1-bediz.png) | [![Profile card · PNG 1 from @napi-rs/canvas](profile-png1-napi.png)](profile-png1-napi.png) | [![Profile card · PNG 1 from canvas](profile-png1-canvas.png)](profile-png1-canvas.png) |

## JPEG, WebP and AVIF outputs

Each image uses quality 85. Compare it with the same package’s [PNG output](#scenario-outputs). See the [resource measurements](../metrics.csv) for file sizes and RGB error.

| Workload | Bediz | @napi-rs/canvas 1.2.1 | canvas 3.2.5 |
| --- | --- | --- | --- |
| Report chart · JPEG | [![Report chart in JPEG from Bediz](report-bediz.jpeg)](report-bediz.jpeg) | [![Report chart in JPEG from @napi-rs/canvas](report-napi.jpeg)](report-napi.jpeg) | [![Report chart in JPEG from canvas](report-canvas.jpeg)](report-canvas.jpeg) |
| Watermark · JPEG | [![Watermark in JPEG from Bediz](watermark-bediz.jpeg)](watermark-bediz.jpeg) | [![Watermark in JPEG from @napi-rs/canvas](watermark-napi.jpeg)](watermark-napi.jpeg) | [![Watermark in JPEG from canvas](watermark-canvas.jpeg)](watermark-canvas.jpeg) |
| Thumbnail · JPEG | [![Thumbnail in JPEG from Bediz](thumbnail-bediz.jpeg)](thumbnail-bediz.jpeg) | [![Thumbnail in JPEG from @napi-rs/canvas](thumbnail-napi.jpeg)](thumbnail-napi.jpeg) | [![Thumbnail in JPEG from canvas](thumbnail-canvas.jpeg)](thumbnail-canvas.jpeg) |
| Report chart · WebP | [![Report chart in WebP from Bediz](report-bediz.webp)](report-bediz.webp) | [![Report chart in WebP from @napi-rs/canvas](report-napi.webp)](report-napi.webp) | Unsupported |
| Watermark · WebP | [![Watermark in WebP from Bediz](watermark-bediz.webp)](watermark-bediz.webp) | [![Watermark in WebP from @napi-rs/canvas](watermark-napi.webp)](watermark-napi.webp) | Unsupported |
| Thumbnail · WebP | [![Thumbnail in WebP from Bediz](thumbnail-bediz.webp)](thumbnail-bediz.webp) | [![Thumbnail in WebP from @napi-rs/canvas](thumbnail-napi.webp)](thumbnail-napi.webp) | Unsupported |
| Report chart · AVIF | [Open Bediz AVIF](report-bediz.avif) | [Open @napi-rs/canvas AVIF](report-napi.avif) | Unsupported |
| Watermark · AVIF | [Open Bediz AVIF](watermark-bediz.avif) | [Open @napi-rs/canvas AVIF](watermark-napi.avif) | Unsupported |
| Thumbnail · AVIF | [Open Bediz AVIF](thumbnail-bediz.avif) | [Open @napi-rs/canvas AVIF](thumbnail-napi.avif) | Unsupported |

## Operation outputs

The RGBA sample is encoded after timing. Gradients, paths, shadows and filters use PNG level 1 without row filtering. The AVIF samples contain an alpha ramp.

| Workload | Bediz | @napi-rs/canvas 1.2.1 | canvas 3.2.5 |
| --- | --- | --- | --- |
| RGBA read + write | [![RGBA read + write from Bediz](rgba-bediz.png)](rgba-bediz.png) | [![RGBA read + write from @napi-rs/canvas](rgba-napi.png)](rgba-napi.png) | [![RGBA read + write from canvas](rgba-canvas.png)](rgba-canvas.png) |
| Vertical gradient | [![Vertical gradient from Bediz](paint-bediz-vertical.png)](paint-bediz-vertical.png) | [![Vertical gradient from @napi-rs/canvas](paint-napi-vertical.png)](paint-napi-vertical.png) | [![Vertical gradient from canvas](paint-canvas-vertical.png)](paint-canvas-vertical.png) |
| Conic gradient | [![Conic gradient from Bediz](paint-bediz-conic.png)](paint-bediz-conic.png) | [![Conic gradient from @napi-rs/canvas](paint-napi-conic.png)](paint-napi-conic.png) | Unsupported |
| Fill + stroke | [![Fill + stroke from Bediz](paint-bediz-paths.png)](paint-bediz-paths.png) | [![Fill + stroke from @napi-rs/canvas](paint-napi-paths.png)](paint-napi-paths.png) | [![Fill + stroke from canvas](paint-canvas-paths.png)](paint-canvas-paths.png) |
| 4 px shadow + PNG | [![4 px shadow + PNG from Bediz](shadow-4-bediz.png)](shadow-4-bediz.png) | [![4 px shadow + PNG from @napi-rs/canvas](shadow-4-napi.png)](shadow-4-napi.png) | [![4 px shadow + PNG from canvas](shadow-4-canvas.png)](shadow-4-canvas.png) |
| CSS filters + PNG | [![CSS filters + PNG from Bediz](filter-2-bediz.png)](filter-2-bediz.png) | [![CSS filters + PNG from @napi-rs/canvas](filter-2-napi.png)](filter-2-napi.png) | Unsupported |
| AVIF · quality 80 | [Open AVIF](avif-q80-bediz.avif) | [Open AVIF](avif-q80-napi.avif) | Unsupported |
