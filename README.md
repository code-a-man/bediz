<img src="docs/assets/bediz.svg" width="100%" alt="Bediz — A high-performance 2D graphics engine written in Blood.">

Bediz is a 2D graphics engine written in [Blood](https://blood-lang.org/). Render charts, thumbnails and profile cards to PNG with the Canvas API in Node.js. Drawing runs on the CPU.

[Node.js API](packages/bediz/README.md) · [Examples](docs/examples.md) · [Build from source](docs/build.md) · [Compatibility](COMPATIBILITY.md) · [Benchmarks](BENCHMARK.md) · [Changelog](CHANGELOG.md)

## Quick start

Use Node.js 18 or later on a [supported platform](packages/bediz/README.md#installation). Linux x64 requires x86-64-v3.

```sh
npm install @code-a-man/bediz
```

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas } from '@code-a-man/bediz'

const canvas = createCanvas(480, 120)
const ctx = canvas.getContext('2d')
ctx.fillStyle = '#090909'
ctx.fillRect(0, 0, 480, 120)
ctx.fillStyle = '#ff4057'
ctx.font = 'bold 56px sans-serif'
ctx.fillText('Bediz', 32, 80)
await writeFile('bediz.png', await canvas.encode('png'))
```

Already using `@napi-rs/canvas`? Start by [changing the import](packages/bediz/README.md#use-an-existing-renderer) and check text layout and image output with your own fixtures.

## Drawing and PNG output

On Apple M4, [Bediz 0.0.2](BENCHMARK.md#measured-build) encoded **873 PNGs/s** at default settings, compared with **125 PNGs/s** for `@napi-rs/canvas` 1.2.1. The test includes importing the same RGBA image into a fresh canvas for each export.

![Drawing and PNG operations per second](docs/assets/throughput.svg)

## Real-world scenarios

Each request draws a report, adds a watermark, resizes a thumbnail or builds a profile card, then encodes the result as a PNG.

![PNG images per second for four real-world workloads](docs/assets/scenarios.svg)

[See all benchmarks, Linux results, CPU time, memory use and sample images](BENCHMARK.md)

[MPL-2.0](LICENSE) · [Copyright](NOTICE) · [Third-party notices](packages/bediz/vendor/) · [Space Grotesk license](assets/OFL.txt)
