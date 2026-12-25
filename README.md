<img src="docs/assets/bediz.svg" width="100%" alt="Bediz — A high-performance 2D graphics engine written in Blood.">

Bediz is a CPU renderer written in [Blood](https://blood-lang.org/). Use the Canvas API in Node.js to turn paths, text and images into PNGs.

[Node.js API](packages/bediz/README.md) · [Examples](docs/examples.md) · [Build from source](docs/build.md) · [Compatibility](COMPATIBILITY.md) · [Benchmarks](BENCHMARK.md)

## Quick start

Use Node.js 24+ on Apple Silicon or Linux x64. Install the [system libraries](packages/bediz/README.md#installation) first.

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

## Drawing and PNG output

Median throughput on Apple M4 with Node.js 24.15.0 and the [benchmark build](BENCHMARK.md#measured-build). Each row uses `@napi-rs/canvas` as the 1× baseline.

![Drawing and PNG operations per second](docs/assets/throughput.svg)

## Real-world scenarios

Each request draws a report, adds a watermark, resizes a thumbnail or builds a profile card, then encodes the result as a PNG.

![PNG images per second for four real-world workloads](docs/assets/scenarios.svg)

[See all benchmarks, Linux results, CPU time, memory use and sample images](BENCHMARK.md)

[MPL-2.0](LICENSE) · [Copyright](NOTICE) · [Third-party notices](packages/bediz/vendor/) · [Space Grotesk license](assets/OFL.txt)
