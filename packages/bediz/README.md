# Bediz

A high-performance 2D graphics engine written in Blood.

Use Bediz in Node.js to turn paths, gradients, fonts and images into a PNG buffer, or export a drawing as SVG or PDF. Bediz runs on the CPU and includes an encoding worker and TypeScript declarations.

[Switch from @napi-rs/canvas](#use-an-existing-renderer) · [Benchmarks](https://github.com/code-a-man/bediz/blob/main/BENCHMARK.md) · [Release notes](https://github.com/code-a-man/bediz/blob/main/CHANGELOG.md)

## Installation

Use Node.js 18 or newer. npm selects the native module for your operating system, architecture and Linux C library.

| System | Architecture | Build target |
| --- | --- | --- |
| macOS | arm64, x64 | macOS 26 on Apple Silicon, macOS 14 on Intel |
| Linux | arm64, x64 (x86-64-v3) | glibc 2.34+ (built on Debian 12) or musl (Alpine) |
| Windows | x64 | UCRT |

```sh
npm install @code-a-man/bediz
```

Keep optional dependencies enabled. If a native module is missing, run `npm install --include=optional` on the target machine. Installation requires no compiler. For text on servers without system fonts, register a font with `GlobalFonts.registerFromPath()` or install `fonts-dejavu-core` on Ubuntu.

For Japanese, Chinese and Korean text, Bediz checks the families in `ctx.font` first. When a glyph is missing, it tries common installed fonts for these languages. Set `ctx.lang` to `ja`, `zh` or `ko` to guide the choice for shared Han characters. On Linux, install a CJK font such as Noto Sans CJK or register your own font and name it in `ctx.font`. Automatic CJK fallback requires system fonts to be enabled. The first lookup may load a large system font. For predictable glyphs across machines, register the same font file and list it explicitly.

Both text modes use CoreText on macOS for complex scripts and Apple Color Emoji. Linux builds include HarfBuzz for shaping. Mixed-direction text also uses FriBidi (`libfribidi.so.0`) when available. For color emoji on Linux, install Noto Color Emoji or register `NotoColorEmoji.ttf` and include its family in `ctx.font`.

## Inspect the package

The main package contains unminified JavaScript, TypeScript declarations and the geometry helper. Both public entry points share the canvas classes and font registry in `dist/core.cjs`.

The matching platform package contains a single `.node` module with the renderer, libavif and libaom. Its version matches the main package exactly. Neither package runs installation scripts.

See `NOTICE` for the matching Blood, C and TypeScript source and [build instructions](https://github.com/code-a-man/bediz/blob/main/docs/build.md#native-targets).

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

## Render a Lottie frame

Load a Lottie JSON file and render its midpoint to PNG.

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas, LottieAnimation } from '@code-a-man/bediz'

const animation = LottieAnimation.loadFromFile('animation.json')
const canvas = createCanvas(animation.width, animation.height)
animation.seek(0.5)
animation.render(canvas.getContext('2d'))
await writeFile('frame.png', await canvas.encode('png'))
```

Use `seek(t)` for a fraction from 0 to 1, `seekFrame(index)` for a frame offset or `seekTime(seconds)` for elapsed time. All three start at the animation's in-point. Pass `{ x, y, width, height }` as the second argument to `render` to center and fit the composition. Rendering preserves existing pixels outside the artwork. Call `ctx.reset()` between frames for independent snapshots.

`LottieAnimation.loadFromData(json, { resourcePath })` accepts a string or Buffer. External images and fonts must be inside the supplied directory or, for `loadFromFile`, the JSON file's directory. Embedded base64 assets also work. Bediz renders common 2D layers, masks, luma mattes, camera projections and character animations. Supported layer effects include fill, tint, tritone, drop shadow and Gaussian blur. Expressions and depth sorting are unsupported. Unpack `.lottie` archives before loading the JSON.

## Encode an animated GIF

Use `GifEncoder` for animation and `canvas.encode('gif')` for a still image. Each call to `addFrame` compresses a snapshot of straight RGBA bytes. The example shares the pixel buffer returned by `getImageData` with a `Uint8Array` view.

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas, GifEncoder } from '@code-a-man/bediz'

const canvas = createCanvas(240, 48)
const ctx = canvas.getContext('2d')
const gif = new GifEncoder(240, 48, { repeat: 0, quality: 10 })

for (let step = 0; step <= 20; step++) {
  ctx.reset()
  ctx.fillStyle = '#090909'
  ctx.fillRect(0, 0, 240, 48)
  ctx.fillStyle = '#ff3048'
  ctx.fillRect(10, 18, 11 * step, 12)
  const { data } = ctx.getImageData(0, 0, 240, 48)
  gif.addFrame(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 240, 48, { delay: 60 })
}
await writeFile('progress.gif', gif.finish())
```

A repeat count of zero loops forever. Delays use milliseconds and round down to 10 ms units with a minimum of 10 ms. For partial frames, set `left`, `top` and a `GifDisposal` mode. Only zero alpha becomes transparent. Each frame supports up to 32 million pixels and 256 palette entries. Lower quality numbers spend more time refining the palette. Both `finish()` and `dispose()` clear the frames for reuse.

## Use an existing renderer

For code using supported Canvas 2D calls, change the module specifier.

```diff
- import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
+ import { createCanvas, GlobalFonts, loadImage } from '@code-a-man/bediz'
```

CommonJS can use `const { createCanvas } = require('@code-a-man/bediz')`. TypeScript projects should install `@types/node` for their Node version.

- Register a font once with `GlobalFonts.registerFromPath(path, 'Card')`. Check the return value before drawing with `ctx.font = '28px Card'`. Node.js workers in the same process share registrations, aliases and removals.
- Pass an image buffer to `await loadImage(bytes)`. JPEG dimensions and pixels reflect EXIF orientation. ICO files use the largest valid PNG or bitmap entry. Use `ctx.drawImage(image, x, y, width, height)` to place it.
- Send the buffer from `await canvas.encode('png')` to a bot client. Use `canvas.encodeSync('png')` when blocking the caller is appropriate.
- Read `canvas.encodeStream('png')` with `for await` or pipe it to a web stream. JPEG and WebP also support streaming. Cancel an unfinished reader to release its frame.

### Node-canvas compatibility

For code using `canvas` or `@napi-rs/canvas/node-canvas`, import the compatibility entry. Both `/node-canvas` and `/node-canvas.js` resolve to the same module in CommonJS and ESM.

```js
import { createCanvas } from '@code-a-man/bediz/node-canvas'

const canvas = createCanvas(320, 180)
const ctx = canvas.getContext('2d')
ctx.fillStyle = '#ff3048'
ctx.fillRect(0, 0, 320, 180)
const png = canvas.createPNGStream()
```

This entry adds Node readable streams, callback forms of `toBuffer()` and `toDataURL()`, and `registerFont()` with `deregisterAllFonts()`. JPEG and WebP quality ranges from 0 to 1. Use `PDFDocument` for PDF output.

### Pixel precision

For higher precision, request `canvas.getContext('2d', { colorType: 'float16' })` on the first call. This doubles pixel storage. On runtimes without `Float16Array`, use `rgba-float32` for pixel transfers. An explicit `rgba-float16` transfer raises `NotSupportedError` there. Some filters and exports use 8-bit channels. Check complex scripts, fallback fonts and transformed SVGs against your own fixtures.

## License

Bediz is licensed under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). See `LICENSE` and `NOTICE` in the archive. If you distribute a modified build, make the covered source files, including your changes, available to recipients under the MPL. Separate application files can use their own license. Third-party notices are in `vendor/`.
