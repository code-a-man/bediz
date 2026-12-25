# Hetzner Linux x64 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 43.7<br><sub>2.72×</sub> | 16.1<br><sub>1×</sub> | 17.9<br><sub>1.11×</sub> |
| [Watermark](jobs.json) | 46.7<br><sub>3.64×</sub> | 12.8<br><sub>1×</sub> | 17<br><sub>1.32×</sub> |
| [Thumbnail](jobs.json) | 105.5<br><sub>2.63×</sub> | 40.1<br><sub>1×</sub> | 28.9<br><sub>0.72×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 72<br><sub>1.47×</sub> | 49<br><sub>1×</sub> | 69.6<br><sub>1.42×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 112.7<br><sub>3.63×</sub> | 31<br><sub>1×</sub> | 58<br><sub>1.87×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 147.8<br><sub>2.86×</sub> | 51.8<br><sub>1×</sub> | 38.4<br><sub>0.74×</sub> |
| [Report chart · WebP](jobs-webp.json) | 34.1<br><sub>2.56×</sub> | 13.3<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 34.1<br><sub>2.94×</sub> | 11.6<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 95.3<br><sub>2.88×</sub> | 33.1<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 5.2<br><sub>1.23×</sub> | 4.2<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 5.1<br><sub>1.26×</sub> | 4<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 19<br><sub>1.26×</sub> | 15.1<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 101<br><sub>3.26×</sub> | 31<br><sub>1×</sub> | 38<br><sub>1.23×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 318<br><sub>2.69×</sub> | 118<br><sub>1×</sub> | 98<br><sub>0.83×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 77<br><sub>3.08×</sub> | 25<br><sub>1×</sub> | 30<br><sub>1.20×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 159<br><sub>2.06×</sub> | 77<br><sub>1×</sub> | 66<br><sub>0.86×</sub> |
| [RGBA read + write](rgba.json) | 651.6<br><sub>1.78×</sub> | 366.9<br><sub>1×</sub> | 353.3<br><sub>0.96×</sub> |
| [Horizontal gradient](paint-results.json) | 933<br><sub>5.36×</sub> | 174<br><sub>1×</sub> | 279<br><sub>1.60×</sub> |
| [Vertical gradient](paint-results.json) | 1,743<br><sub>5.23×</sub> | 333<br><sub>1×</sub> | 345<br><sub>1.04×</sub> |
| [Diagonal gradient](paint-results.json) | 252<br><sub>2.57×</sub> | 98<br><sub>1×</sub> | 149<br><sub>1.52×</sub> |
| [Radial gradient](paint-results.json) | 224<br><sub>2.33×</sub> | 96<br><sub>1×</sub> | 97<br><sub>1.01×</sub> |
| [Conic gradient](paint-results.json) | 253<br><sub>2.30×</sub> | 110<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 377<br><sub>2.43×</sub> | 155<br><sub>1×</sub> | 171<br><sub>1.10×</sub> |
| [Dashed stroke](paint-results.json) | 945<br><sub>2.72×</sub> | 348<br><sub>1×</sub> | 257<br><sub>0.74×</sub> |
| [Fill + stroke](paint-results.json) | 302<br><sub>2.20×</sub> | 137<br><sub>1×</sub> | 159<br><sub>1.16×</sub> |
| [Shadow · 0 px](shadow-results.json) | 2,445.1<br><sub>3.14×</sub> | 778.2<br><sub>1×</sub> | 822.8<br><sub>1.06×</sub> |
| [Shadow · 4 px](shadow-results.json) | 1,112.1<br><sub>1.83×</sub> | 606.1<br><sub>1×</sub> | 280.6<br><sub>0.46×</sub> |
| [Shadow · 20 px](shadow-results.json) | 809.9<br><sub>1.66×</sub> | 489<br><sub>1×</sub> | 171.9<br><sub>0.35×</sub> |
| [CSS filter · 0 px](filter-results.json) | 1,003.8<br><sub>5.38×</sub> | 186.7<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 603.7<br><sub>6.56×</sub> | 92<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 403.3<br><sub>5.66×</sub> | 71.3<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 21.8<br><sub>0.71×</sub> | 30.9<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 151.5<br><sub>2.19×</sub> | 69.3<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 15.9<br><sub>0.71×</sub> | 22.3<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 298.9<br><sub>3.33×</sub> | 89.8<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 321.2<br><sub>3.33×</sub> | 96.3<br><sub>1×</sub> | 239.1<br><sub>2.48×</sub> |
| [Export · JPEG 100](export-results.json) | 213<br><sub>3.94×</sub> | 54.1<br><sub>1×</sub> | 207.2<br><sub>3.83×</sub> |
| [Export · WebP 100](export-results.json) | 163.2<br><sub>3.28×</sub> | 49.8<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 94.6<br><sub>5.99×</sub> | 15.8<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 105.3<br><sub>3.39×</sub> | 31.1<br><sub>1×</sub> | 39.1<br><sub>1.26×</sub> |
| [Export · PNG 1](export-results.json) | 382.8<br><sub>3.03×</sub> | 126.3<br><sub>1×</sub> | 126.6<br><sub>1.00×</sub> |
