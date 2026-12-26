# Apple M4 results

[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)

Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.

Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.

| Workload | Bediz | @napi-rs/canvas | canvas |
| --- | ---: | ---: | ---: |
| [Report chart](jobs.json) | 376.8<br><sub>6.14×</sub> | 61.4<br><sub>1×</sub> | 46.2<br><sub>0.75×</sub> |
| [Watermark](jobs.json) | 340.9<br><sub>5.96×</sub> | 57.2<br><sub>1×</sub> | 44<br><sub>0.77×</sub> |
| [Thumbnail](jobs.json) | 700.1<br><sub>2.80×</sub> | 250.3<br><sub>1×</sub> | 119.3<br><sub>0.48×</sub> |
| [Report chart · JPEG](jobs-jpeg.json) | 417.6<br><sub>1.36×</sub> | 307.2<br><sub>1×</sub> | 290<br><sub>0.94×</sub> |
| [Watermark · JPEG](jobs-jpeg.json) | 400.9<br><sub>1.58×</sub> | 254.1<br><sub>1×</sub> | 244.4<br><sub>0.96×</sub> |
| [Thumbnail · JPEG](jobs-jpeg.json) | 793.5<br><sub>1.67×</sub> | 476.3<br><sub>1×</sub> | 179.3<br><sub>0.38×</sub> |
| [Report chart · WebP](jobs-webp.json) | 157.1<br><sub>4.28×</sub> | 36.7<br><sub>1×</sub> | — |
| [Watermark · WebP](jobs-webp.json) | 159.7<br><sub>4.19×</sub> | 38.2<br><sub>1×</sub> | — |
| [Thumbnail · WebP](jobs-webp.json) | 515.9<br><sub>2.74×</sub> | 187.9<br><sub>1×</sub> | — |
| [Report chart · AVIF](jobs-avif.json) | 22.5<br><sub>1.13×</sub> | 19.9<br><sub>1×</sub> | — |
| [Watermark · AVIF](jobs-avif.json) | 21.8<br><sub>1.09×</sub> | 20<br><sub>1×</sub> | — |
| [Thumbnail · AVIF](jobs-avif.json) | 88.3<br><sub>1.08×</sub> | 81.6<br><sub>1×</sub> | — |
| [Profile card · PNG 6](node-profile-results.json) | 693<br><sub>5.63×</sub> | 123<br><sub>1×</sub> | 94<br><sub>0.76×</sub> |
| [Profile card · PNG 1](node-profile-results.json) | 1,270<br><sub>2.28×</sub> | 558<br><sub>1×</sub> | 320<br><sub>0.57×</sub> |
| [Async profile · PNG 6](async-profile-results.json) | 675<br><sub>5.49×</sub> | 123<br><sub>1×</sub> | 100<br><sub>0.81×</sub> |
| [Async profile · PNG 1](async-profile-results.json) | 1,242<br><sub>2.26×</sub> | 550<br><sub>1×</sub> | 321<br><sub>0.58×</sub> |
| [RGBA read + write](rgba.json) | 6,785.3<br><sub>2.42×</sub> | 2,807.1<br><sub>1×</sub> | 2,788<br><sub>0.99×</sub> |
| [Horizontal gradient](paint-results.json) | 3,216<br><sub>5.55×</sub> | 579<br><sub>1×</sub> | 940<br><sub>1.62×</sub> |
| [Vertical gradient](paint-results.json) | 7,201<br><sub>6.44×</sub> | 1,118<br><sub>1×</sub> | 1,056<br><sub>0.94×</sub> |
| [Diagonal gradient](paint-results.json) | 699<br><sub>2.37×</sub> | 295<br><sub>1×</sub> | 505<br><sub>1.71×</sub> |
| [Radial gradient](paint-results.json) | 666<br><sub>2.30×</sub> | 290<br><sub>1×</sub> | 355<br><sub>1.22×</sub> |
| [Conic gradient](paint-results.json) | 809<br><sub>2.39×</sub> | 338<br><sub>1×</sub> | — |
| [Path fill](paint-results.json) | 1,196<br><sub>2.27×</sub> | 528<br><sub>1×</sub> | 581<br><sub>1.10×</sub> |
| [Dashed stroke](paint-results.json) | 3,797<br><sub>2.56×</sub> | 1,485<br><sub>1×</sub> | 857<br><sub>0.58×</sub> |
| [Fill + stroke](paint-results.json) | 1,048<br><sub>2.13×</sub> | 492<br><sub>1×</sub> | 509<br><sub>1.03×</sub> |
| [Shadow · 0 px](shadow-results.json) | 11,135.1<br><sub>2.85×</sub> | 3,910.6<br><sub>1×</sub> | 2,704.6<br><sub>0.69×</sub> |
| [Shadow · 4 px](shadow-results.json) | 5,592.5<br><sub>2.09×</sub> | 2,682.1<br><sub>1×</sub> | 902.3<br><sub>0.34×</sub> |
| [Shadow · 20 px](shadow-results.json) | 3,452.8<br><sub>2.01×</sub> | 1,721.8<br><sub>1×</sub> | 522.3<br><sub>0.30×</sub> |
| [CSS filter · 0 px](filter-results.json) | 4,660.3<br><sub>6.54×</sub> | 712.4<br><sub>1×</sub> | — |
| [CSS filter · 2 px](filter-results.json) | 2,958.5<br><sub>20.74×</sub> | 142.6<br><sub>1×</sub> | — |
| [CSS filter · 8 px](filter-results.json) | 2,057<br><sub>18.56×</sub> | 110.8<br><sub>1×</sub> | — |
| [AVIF · quality 80](codec-node.json) | 155.8<br><sub>1.04×</sub> | 149.6<br><sub>1×</sub> | — |
| [WebP · quality 80](codec-node.json) | 1,017.3<br><sub>4.06×</sub> | 250.7<br><sub>1×</sub> | — |
| [AVIF · quality 100](codec-node.json) | 95.5<br><sub>1.03×</sub> | 92.7<br><sub>1×</sub> | — |
| [WebP · quality 100](codec-node.json) | 1,703.9<br><sub>5.52×</sub> | 308.9<br><sub>1×</sub> | — |
| [Export · JPEG 92](export-results.json) | 1,426.7<br><sub>2.11×</sub> | 676.8<br><sub>1×</sub> | 1,404.5<br><sub>2.08×</sub> |
| [Export · JPEG 100](export-results.json) | 727.5<br><sub>2.37×</sub> | 307.3<br><sub>1×</sub> | 1,142.3<br><sub>3.72×</sub> |
| [Export · WebP 100](export-results.json) | 1,253.1<br><sub>6.09×</sub> | 205.7<br><sub>1×</sub> | — |
| [Export · GIF](export-results.json) | 367.7<br><sub>5.41×</sub> | 67.9<br><sub>1×</sub> | — |
| [Export · Default PNG](export-results.json) | 872.6<br><sub>6.96×</sub> | 125.4<br><sub>1×</sub> | 100<br><sub>0.80×</sub> |
| [Export · PNG 1](export-results.json) | 2,085.2<br><sub>3.20×</sub> | 652.2<br><sub>1×</sub> | 418.8<br><sub>0.64×</sub> |
