# Hetzner Linux x64 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 43.9<br><sub>2.67×</sub> | 16.5<br><sub>1×</sub> | 17.2<br><sub>1.05×</sub> |
| [Watermark](jobs.json) | 45.5<br><sub>3.42×</sub> | 13.3<br><sub>1×</sub> | 16.8<br><sub>1.26×</sub> |
| [Thumbnail](jobs.json) | 111.7<br><sub>2.99×</sub> | 37.4<br><sub>1×</sub> | 31.5<br><sub>0.84×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 72.6<br><sub>1.49×</sub> | 48.6<br><sub>1×</sub> | 71.2<br><sub>1.46×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 120.3<br><sub>4.01×</sub> | 30<br><sub>1×</sub> | 56.9<br><sub>1.90×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 144.9<br><sub>3.10×</sub> | 46.7<br><sub>1×</sub> | 34.8<br><sub>0.74×</sub> |
| [Report chart · WebP](jobs-webp.json) | 32.2<br><sub>2.40×</sub> | 13.4<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 35.7<br><sub>3.05×</sub> | 11.7<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 93.2<br><sub>2.59×</sub> | 36<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 5<br><sub>1.17×</sub> | 4.2<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 4.8<br><sub>1.22×</sub> | 4<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 18.9<br><sub>1.24×</sub> | 15.2<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 103<br><sub>3.32×</sub> | 31<br><sub>1×</sub> | 37<br><sub>1.19×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 301<br><sub>2.57×</sub> | 117<br><sub>1×</sub> | 99<br><sub>0.85×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 76<br><sub>3.04×</sub> | 25<br><sub>1×</sub> | 30<br><sub>1.20×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 192<br><sub>2.37×</sub> | 81<br><sub>1×</sub> | 67<br><sub>0.83×</sub> |
| [RGBA read + write](rgba.json) | 791.7<br><sub>2.36×</sub> | 335.3<br><sub>1×</sub> | 407.4<br><sub>1.22×</sub> |
| [Horizontal gradient](paint-results.json) | 967<br><sub>5.26×</sub> | 184<br><sub>1×</sub> | 285<br><sub>1.55×</sub> |
| [Vertical gradient](paint-results.json) | 1,830<br><sub>5.20×</sub> | 352<br><sub>1×</sub> | 331<br><sub>0.94×</sub> |
| [Diagonal gradient](paint-results.json) | 261<br><sub>2.69×</sub> | 97<br><sub>1×</sub> | 144<br><sub>1.48×</sub> |
| [Radial gradient](paint-results.json) | 237<br><sub>2.42×</sub> | 98<br><sub>1×</sub> | 97<br><sub>0.99×</sub> |
| [Conic gradient](paint-results.json) | 268<br><sub>2.35×</sub> | 114<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 369<br><sub>2.41×</sub> | 153<br><sub>1×</sub> | 180<br><sub>1.18×</sub> |
| [Dashed stroke](paint-results.json) | 909<br><sub>2.57×</sub> | 354<br><sub>1×</sub> | 275<br><sub>0.78×</sub> |
| [Fill + stroke](paint-results.json) | 312<br><sub>2.33×</sub> | 134<br><sub>1×</sub> | 157<br><sub>1.17×</sub> |
| [Shadow · 0 px](shadow-results.json) | 2,380.9<br><sub>2.66×</sub> | 896.7<br><sub>1×</sub> | 838.4<br><sub>0.93×</sub> |
| [Shadow · 4 px](shadow-results.json) | 1,137.1<br><sub>1.92×</sub> | 592.4<br><sub>1×</sub> | 248.4<br><sub>0.42×</sub> |
| [Shadow · 20 px](shadow-results.json) | 754.9<br><sub>1.67×</sub> | 453.2<br><sub>1×</sub> | 167.1<br><sub>0.37×</sub> |
| [CSS filter · 0 px](filter-results.json) | 1,116.9<br><sub>5.69×</sub> | 196.5<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 619.4<br><sub>6.43×</sub> | 96.3<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 437.6<br><sub>5.96×</sub> | 73.4<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 20.6<br><sub>0.67×</sub> | 30.9<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 202.6<br><sub>2.90×</sub> | 69.8<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 16<br><sub>0.71×</sub> | 22.4<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 294.6<br><sub>3.58×</sub> | 82.4<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 328.3<br><sub>3.64×</sub> | 90.3<br><sub>1×</sub> | 234.5<br><sub>2.60×</sub> |
| [Export · JPEG 100](export-results.json) | 192.2<br><sub>3.56×</sub> | 53.9<br><sub>1×</sub> | 190.2<br><sub>3.53×</sub> |
| [Export · WebP 100](export-results.json) | 169.2<br><sub>3.29×</sub> | 51.4<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 101.3<br><sub>6.22×</sub> | 16.3<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 109<br><sub>3.36×</sub> | 32.4<br><sub>1×</sub> | 39.3<br><sub>1.21×</sub> |
| [Export · PNG 1](export-results.json) | 359.3<br><sub>2.93×</sub> | 122.8<br><sub>1×</sub> | 130.1<br><sub>1.06×</sub> |
