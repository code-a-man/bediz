# Apple M4 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 126.5<br><sub>1.91×</sub> | 66.3<br><sub>1×</sub> | 50.5<br><sub>0.76×</sub> |
| [Watermark](jobs.json) | 129.8<br><sub>2.06×</sub> | 63<br><sub>1×</sub> | 44.6<br><sub>0.71×</sub> |
| [Thumbnail](jobs.json) | 491.9<br><sub>1.80×</sub> | 273.9<br><sub>1×</sub> | 129.9<br><sub>0.47×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 409.2<br><sub>1.18×</sub> | 347.1<br><sub>1×</sub> | 310.9<br><sub>0.90×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 451.1<br><sub>1.56×</sub> | 288.8<br><sub>1×</sub> | 276.1<br><sub>0.96×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 765.7<br><sub>1.44×</sub> | 532<br><sub>1×</sub> | 190.5<br><sub>0.36×</sub> |
| [Report chart · WebP](jobs-webp.json) | 101<br><sub>2.37×</sub> | 42.5<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 100.5<br><sub>2.53×</sub> | 39.8<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 381.8<br><sub>2.00×</sub> | 190.6<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 21.7<br><sub>1.07×</sub> | 20.3<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 21.2<br><sub>1.05×</sub> | 20.2<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 91.1<br><sub>1.17×</sub> | 78<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 283<br><sub>2.18×</sub> | 130<br><sub>1×</sub> | 102<br><sub>0.78×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 1,402<br><sub>2.43×</sub> | 578<br><sub>1×</sub> | 330<br><sub>0.57×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 281<br><sub>2.27×</sub> | 124<br><sub>1×</sub> | 104<br><sub>0.84×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 1,204<br><sub>2.03×</sub> | 593<br><sub>1×</sub> | 313<br><sub>0.53×</sub> |
| [RGBA read + write](rgba.json) | 6,664.1<br><sub>2.34×</sub> | 2,852.6<br><sub>1×</sub> | 2,548.2<br><sub>0.89×</sub> |
| [Horizontal gradient](paint-results.json) | 3,309<br><sub>5.41×</sub> | 612<br><sub>1×</sub> | 976<br><sub>1.59×</sub> |
| [Vertical gradient](paint-results.json) | 7,408<br><sub>6.80×</sub> | 1,089<br><sub>1×</sub> | 1,025<br><sub>0.94×</sub> |
| [Diagonal gradient](paint-results.json) | 688<br><sub>2.39×</sub> | 288<br><sub>1×</sub> | 495<br><sub>1.72×</sub> |
| [Radial gradient](paint-results.json) | 655<br><sub>2.25×</sub> | 291<br><sub>1×</sub> | 349<br><sub>1.20×</sub> |
| [Conic gradient](paint-results.json) | 814<br><sub>2.39×</sub> | 340<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 1,168<br><sub>2.30×</sub> | 507<br><sub>1×</sub> | 553<br><sub>1.09×</sub> |
| [Dashed stroke](paint-results.json) | 3,205<br><sub>2.18×</sub> | 1,472<br><sub>1×</sub> | 865<br><sub>0.59×</sub> |
| [Fill + stroke](paint-results.json) | 1,014<br><sub>2.01×</sub> | 505<br><sub>1×</sub> | 508<br><sub>1.01×</sub> |
| [Shadow · 0 px](shadow-results.json) | 10,185.7<br><sub>2.51×</sub> | 4,060.7<br><sub>1×</sub> | 2,786.3<br><sub>0.69×</sub> |
| [Shadow · 4 px](shadow-results.json) | 6,018.5<br><sub>2.01×</sub> | 2,992.6<br><sub>1×</sub> | 831<br><sub>0.28×</sub> |
| [Shadow · 20 px](shadow-results.json) | 3,754.6<br><sub>1.67×</sub> | 2,243.3<br><sub>1×</sub> | 504.2<br><sub>0.22×</sub> |
| [CSS filter · 0 px](filter-results.json) | 4,923.9<br><sub>6.50×</sub> | 758.1<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 2,779.4<br><sub>18.67×</sub> | 148.9<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 2,048.6<br><sub>17.62×</sub> | 116.3<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 171.3<br><sub>1.10×</sub> | 156<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 687.7<br><sub>2.68×</sub> | 257<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 94.1<br><sub>1.05×</sub> | 89.9<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 1,928.3<br><sub>5.95×</sub> | 324.1<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 1,462.7<br><sub>2.10×</sub> | 696.9<br><sub>1×</sub> | 1,440<br><sub>2.07×</sub> |
| [Export · JPEG 100](export-results.json) | 880<br><sub>2.54×</sub> | 346.9<br><sub>1×</sub> | 1,253.6<br><sub>3.61×</sub> |
| [Export · WebP 100](export-results.json) | 1,639.7<br><sub>7.23×</sub> | 226.7<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 428<br><sub>5.69×</sub> | 75.3<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 325.5<br><sub>2.46×</sub> | 132.3<br><sub>1×</sub> | 107.7<br><sub>0.81×</sub> |
| [Export · PNG 1](export-results.json) | 2,103.2<br><sub>3.14×</sub> | 670.1<br><sub>1×</sub> | 440.7<br><sub>0.66×</sub> |
