# Apple M4 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 122.2<br><sub>1.86×</sub> | 65.7<br><sub>1×</sub> | 48.5<br><sub>0.74×</sub> |
| [Watermark](jobs.json) | 124.7<br><sub>2.00×</sub> | 62.4<br><sub>1×</sub> | 46.9<br><sub>0.75×</sub> |
| [Thumbnail](jobs.json) | 472.2<br><sub>1.77×</sub> | 267.4<br><sub>1×</sub> | 121.9<br><sub>0.46×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 407.7<br><sub>1.20×</sub> | 340<br><sub>1×</sub> | 313.4<br><sub>0.92×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 456.7<br><sub>1.76×</sub> | 259.6<br><sub>1×</sub> | 244.7<br><sub>0.94×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 739.6<br><sub>1.41×</sub> | 526.2<br><sub>1×</sub> | 182.4<br><sub>0.35×</sub> |
| [Report chart · WebP](jobs-webp.json) | 94.2<br><sub>2.30×</sub> | 41<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 100.5<br><sub>2.46×</sub> | 40.9<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 401<br><sub>1.99×</sub> | 201.8<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 22.4<br><sub>1.04×</sub> | 21.5<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 22.1<br><sub>1.09×</sub> | 20.3<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 94.5<br><sub>1.11×</sub> | 85.4<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 304<br><sub>2.36×</sub> | 129<br><sub>1×</sub> | 105<br><sub>0.81×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 1,320<br><sub>2.17×</sub> | 608<br><sub>1×</sub> | 331<br><sub>0.54×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 277<br><sub>2.22×</sub> | 125<br><sub>1×</sub> | 100<br><sub>0.80×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 1,293<br><sub>2.18×</sub> | 593<br><sub>1×</sub> | 344<br><sub>0.58×</sub> |
| [RGBA read + write](rgba.json) | 6,512.1<br><sub>2.32×</sub> | 2,805.9<br><sub>1×</sub> | 2,547.1<br><sub>0.91×</sub> |
| [Horizontal gradient](paint-results.json) | 3,370<br><sub>5.45×</sub> | 618<br><sub>1×</sub> | 979<br><sub>1.58×</sub> |
| [Vertical gradient](paint-results.json) | 7,786<br><sub>6.81×</sub> | 1,144<br><sub>1×</sub> | 1,124<br><sub>0.98×</sub> |
| [Diagonal gradient](paint-results.json) | 724<br><sub>2.34×</sub> | 310<br><sub>1×</sub> | 522<br><sub>1.68×</sub> |
| [Radial gradient](paint-results.json) | 682<br><sub>2.27×</sub> | 300<br><sub>1×</sub> | 366<br><sub>1.22×</sub> |
| [Conic gradient](paint-results.json) | 828<br><sub>2.39×</sub> | 346<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 1,248<br><sub>2.32×</sub> | 539<br><sub>1×</sub> | 574<br><sub>1.06×</sub> |
| [Dashed stroke](paint-results.json) | 3,681<br><sub>2.37×</sub> | 1,551<br><sub>1×</sub> | 892<br><sub>0.58×</sub> |
| [Fill + stroke](paint-results.json) | 1,055<br><sub>2.16×</sub> | 489<br><sub>1×</sub> | 500<br><sub>1.02×</sub> |
| [Shadow · 0 px](shadow-results.json) | 10,157.2<br><sub>2.70×</sub> | 3,757.4<br><sub>1×</sub> | 2,725<br><sub>0.73×</sub> |
| [Shadow · 4 px](shadow-results.json) | 6,158.7<br><sub>2.11×</sub> | 2,923<br><sub>1×</sub> | 853.7<br><sub>0.29×</sub> |
| [Shadow · 20 px](shadow-results.json) | 3,609.2<br><sub>1.64×</sub> | 2,203.9<br><sub>1×</sub> | 486.1<br><sub>0.22×</sub> |
| [CSS filter · 0 px](filter-results.json) | 5,062.8<br><sub>6.68×</sub> | 758.3<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 2,946.2<br><sub>20.43×</sub> | 144.2<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 1,997.4<br><sub>18.32×</sub> | 109<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 173.9<br><sub>1.12×</sub> | 154.9<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 675.7<br><sub>3.61×</sub> | 187.1<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 90.8<br><sub>1.01×</sub> | 89.6<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 1,748.2<br><sub>6.23×</sub> | 280.8<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 1,458.3<br><sub>2.23×</sub> | 653.4<br><sub>1×</sub> | 1,390.2<br><sub>2.13×</sub> |
| [Export · JPEG 100](export-results.json) | 874.1<br><sub>2.59×</sub> | 338<br><sub>1×</sub> | 1,218.1<br><sub>3.60×</sub> |
| [Export · WebP 100](export-results.json) | 1,522.8<br><sub>6.74×</sub> | 225.8<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 425.5<br><sub>5.63×</sub> | 75.6<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 317.7<br><sub>2.44×</sub> | 130<br><sub>1×</sub> | 106.4<br><sub>0.82×</sub> |
| [Export · PNG 1](export-results.json) | 2,057.9<br><sub>3.22×</sub> | 639.5<br><sub>1×</sub> | 421<br><sub>0.66×</sub> |
