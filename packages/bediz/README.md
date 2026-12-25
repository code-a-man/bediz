# Bediz

A high-performance 2D graphics engine written in Blood.

Use Bediz in Node.js to turn paths, gradients, fonts and images into a PNG buffer, or export a drawing as SVG or PDF. The package includes the native CPU renderer, an encoding worker and TypeScript declarations. It has no npm runtime dependencies.

## Installation

Use Node.js 24 or newer. Install both codec libraries before loading Bediz, even when you only need PNG.

| Prebuilt module | Runtime requirements |
| --- | --- |
| Apple Silicon, macOS 26+ | `brew install libavif webp` under `/opt/homebrew` |
| Linux x64, glibc 2.38+ | `libavif.so.16` and `libwebp.so.7`. On Ubuntu 24.04 use `sudo apt install libavif16 libwebp7` |

```sh
npm install @code-a-man/bediz
```

The package needs no compiler. Intel Macs, Linux ARM64, musl and Windows are unsupported. For text on servers without system fonts, register a font with `GlobalFonts.registerFromPath()` or install `fonts-dejavu-core` on Ubuntu.

## Inspect the package

Bediz ships unminified JavaScript and its TypeScript sources. Follow the `// src/...` comments in `dist/index.cjs`, `dist/binding.cjs` and `dist/worker.cjs` to the files under `src/`. The geometry helper is in `vendor/geometry.cjs`.

The two `.node` files are compiled native modules. The loader selects one for the current platform. The package has no install scripts and downloads no binaries during installation.

The `native/` directory contains the Blood and C sources for both modules. To rebuild for your machine, install Blood 0.0.22, a C compiler, pkg-config and the development files for libavif and libwebp. From the extracted package directory, run the following commands.

```sh
cd native
blood pkg fetch
sh bindings/node/build.sh
```

The rebuilt module is in `native/packages/bediz/dist/`. The prebuilt modules in `dist/` stay unchanged.

## Render a progress bar

Save this as `progress.mjs` and run `node progress.mjs`.

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas } from '@code-a-man/bediz'

const canvas = createCanvas(480, 120)
const ctx = canvas.getContext('2d')
ctx.fillStyle = '#090909'
ctx.fillRect(0, 0, 480, 120)
ctx.fillStyle = '#30292a'
ctx.fillRect(32, 50, 416, 20)
const fill = ctx.createLinearGradient(32, 0, 344, 0)
fill.addColorStop(0, '#b51030')
fill.addColorStop(1, '#ff4258')
ctx.fillStyle = fill
ctx.fillRect(32, 50, 312, 20)
await writeFile('progress.png', await canvas.encode('png'))
```

## Use an existing renderer

For code using supported Canvas 2D calls, change the module specifier.

```diff
- import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
+ import { createCanvas, GlobalFonts, loadImage } from '@code-a-man/bediz'
```

CommonJS can use `const { createCanvas } = require('@code-a-man/bediz')`. TypeScript projects should install `@types/node` for their Node version.

- Register the font once with `GlobalFonts.registerFromPath(path, 'Card')`. Check the return value before drawing with `ctx.font = '28px Card'`.
- Pass a downloaded avatar buffer to `await loadImage(bytes)`. Use `ctx.drawImage(image, x, y, width, height)` to place it.
- Send the buffer from `await canvas.encode('png')` to a bot client. Use `canvas.encodeSync('png')` when blocking the caller is appropriate.

Bediz supports part of the Canvas API. Check complex scripts, fallback fonts, transformed SVGs and path coverage against your own fixtures. The `float16` option changes the channel representation returned by `canvas.data()`. Drawing and compositing use RGBA8 precision.

## License

Bediz is licensed under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). See `LICENSE` and `NOTICE` in the archive. If you distribute a modified build, make the covered source files, including your changes, available to recipients under the MPL. Separate application files can use their own license. Third-party notices are in `vendor/`.
