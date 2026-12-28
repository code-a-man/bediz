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

Bediz 0.0.3 includes HarfBuzz on Linux and can use installed fonts for missing Japanese, Chinese and Korean glyphs. To control the appearance of text across systems, [register your own fonts](packages/bediz/README.md#installation).

The [0.0.3 benchmark report](BENCHMARK.md) covers 44 workloads on Apple M4 and Linux x64. Each timed profile card uses a different name, rank, level, XP value and avatar. The report includes the raw throughput from all four rounds and explains what the timers cover.

[MPL-2.0](LICENSE) · [Copyright](NOTICE) · [Third-party notices](packages/bediz/vendor/) · [Space Grotesk license](assets/OFL.txt)
