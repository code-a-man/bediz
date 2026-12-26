# Hetzner Linux x64 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 100<br><sub>6.26×</sub> | 16<br><sub>1×</sub> | 17.5<br><sub>1.09×</sub> |
| [Watermark](jobs.json) | 83.9<br><sub>6.84×</sub> | 12.3<br><sub>1×</sub> | 15.6<br><sub>1.27×</sub> |
| [Thumbnail](jobs.json) | 193.8<br><sub>5.31×</sub> | 36.5<br><sub>1×</sub> | 29.3<br><sub>0.80×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 84.4<br><sub>1.92×</sub> | 44<br><sub>1×</sub> | 66.2<br><sub>1.50×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 100<br><sub>3.64×</sub> | 27.4<br><sub>1×</sub> | 57.7<br><sub>2.10×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 225.1<br><sub>4.51×</sub> | 49.9<br><sub>1×</sub> | 38<br><sub>0.76×</sub> |
| [Report chart · WebP](jobs-webp.json) | 39.9<br><sub>3.13×</sub> | 12.8<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 44.4<br><sub>3.84×</sub> | 11.6<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 157<br><sub>4.82×</sub> | 32.6<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 4.9<br><sub>1.18×</sub> | 4.1<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 4.7<br><sub>1.16×</sub> | 4<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 20.5<br><sub>1.37×</sub> | 15<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 188<br><sub>6.06×</sub> | 31<br><sub>1×</sub> | 37<br><sub>1.19×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 305<br><sub>2.58×</sub> | 118<br><sub>1×</sub> | 100<br><sub>0.85×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 114<br><sub>4.56×</sub> | 25<br><sub>1×</sub> | 29<br><sub>1.16×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 161<br><sub>1.99×</sub> | 81<br><sub>1×</sub> | 65<br><sub>0.80×</sub> |
| [RGBA read + write](rgba.json) | 776.7<br><sub>2.02×</sub> | 383.6<br><sub>1×</sub> | 373.9<br><sub>0.97×</sub> |
| [Horizontal gradient](paint-results.json) | 986<br><sub>5.03×</sub> | 196<br><sub>1×</sub> | 306<br><sub>1.56×</sub> |
| [Vertical gradient](paint-results.json) | 1,811<br><sub>5.52×</sub> | 328<br><sub>1×</sub> | 321<br><sub>0.98×</sub> |
| [Diagonal gradient](paint-results.json) | 251<br><sub>2.54×</sub> | 99<br><sub>1×</sub> | 142<br><sub>1.43×</sub> |
| [Radial gradient](paint-results.json) | 259<br><sub>2.67×</sub> | 97<br><sub>1×</sub> | 99<br><sub>1.02×</sub> |
| [Conic gradient](paint-results.json) | 266<br><sub>2.31×</sub> | 115<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 395<br><sub>2.52×</sub> | 157<br><sub>1×</sub> | 179<br><sub>1.14×</sub> |
| [Dashed stroke](paint-results.json) | 1,053<br><sub>2.85×</sub> | 369<br><sub>1×</sub> | 249<br><sub>0.67×</sub> |
| [Fill + stroke](paint-results.json) | 330<br><sub>2.26×</sub> | 146<br><sub>1×</sub> | 165<br><sub>1.13×</sub> |
| [Shadow · 0 px](shadow-results.json) | 2,434.3<br><sub>2.61×</sub> | 931.5<br><sub>1×</sub> | 755.9<br><sub>0.81×</sub> |
| [Shadow · 4 px](shadow-results.json) | 1,202.5<br><sub>1.92×</sub> | 626.3<br><sub>1×</sub> | 286<br><sub>0.46×</sub> |
| [Shadow · 20 px](shadow-results.json) | 866.1<br><sub>1.70×</sub> | 509.2<br><sub>1×</sub> | 165.8<br><sub>0.33×</sub> |
| [CSS filter · 0 px](filter-results.json) | 1,075.1<br><sub>5.41×</sub> | 198.7<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 627.1<br><sub>7.00×</sub> | 89.6<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 446.3<br><sub>6.10×</sub> | 73.2<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 34.5<br><sub>1.07×</sub> | 32.2<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 230.5<br><sub>3.44×</sub> | 67<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 21.1<br><sub>0.92×</sub> | 23.1<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 320.8<br><sub>3.44×</sub> | 93.2<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 327.7<br><sub>3.40×</sub> | 96.5<br><sub>1×</sub> | 238.3<br><sub>2.47×</sub> |
| [Export · JPEG 100](export-results.json) | 178.3<br><sub>3.40×</sub> | 52.5<br><sub>1×</sub> | 208.8<br><sub>3.98×</sub> |
| [Export · WebP 100](export-results.json) | 158<br><sub>3.05×</sub> | 51.8<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 95.7<br><sub>6.06×</sub> | 15.8<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 219.4<br><sub>6.90×</sub> | 31.8<br><sub>1×</sub> | 40.8<br><sub>1.28×</sub> |
| [Export · PNG 1](export-results.json) | 368.5<br><sub>3.18×</sub> | 116<br><sub>1×</sub> | 123<br><sub>1.06×</sub> |
