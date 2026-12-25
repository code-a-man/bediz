# Building and testing

Run commands from the repository root. The [workspace](../workspace.blood) pins Blood 0.0.22. Install it using the [Blood toolchain instructions](https://github.com/anomalyco/blood). A standalone Blood program does not require Node.js.

## Core

```sh
blood pkg fetch
mkdir -p .build out
(cd src && blood check && blood lint && blood test)
(cd src && blood build swatch.main --opt 3 -o ../.build/swatch)
.build/swatch
```

The [swatch example](../src/examples/surface.blood) draws and mirrors a 256 × 256 image into `out/surface.png`. Other self-contained examples include [coast](../src/examples/coast.blood), [orbit](../src/examples/orbit.blood) and [summit](../src/examples/summit.blood). Use their namespace in place of `swatch`. Run the executable from the root so relative font and output paths resolve.

## Node package

Install Node.js 24+, pnpm, a C toolchain, pkg-config, libavif 1.x and libwebp development files. On Apple Silicon use `brew install pkgconf libavif webp`. On Ubuntu 24.04 use `sudo apt install build-essential pkg-config libavif-dev libwebp-dev`.

```sh
blood pkg fetch
pnpm --dir packages install --frozen-lockfile
(cd bindings/node && blood check && blood lint)
pnpm --dir packages/bediz lint
npm run test:node
```

The last command rebuilds the host module, checks the TypeScript examples and runs Vitest. Use `npm run build` to rebuild without tests. The root package resolves `bediz` to the local build. Its npm dependencies are for comparisons. Install them with `npm ci` only when running the [benchmarks](../BENCHMARK.md) or upstream fixtures. If npm skips the install script for the Cairo reference, run `npm rebuild canvas --ignore-scripts=false` before benchmarking.

## Pack a release

Build the same revision on both target machines. On macOS set `MACOSX_DEPLOYMENT_TARGET=26.0`. Put both `bediz.darwin-arm64.node` and `bediz.linux-x64.node` in `packages/bediz/dist/`. Use a clean build of the current revision for each platform. A JavaScript rebuild preserves the other platform's module.

```sh
npm run pack:release
cd out
shasum -a 256 -c code-a-man-bediz-0.0.1.tgz.sha256
npm publish ./code-a-man-bediz-0.0.1.tgz --tag latest --access public --dry-run
```

Set `BEDIZ_BLOOD_DIR` if the toolchain notices are outside `~/.blood/toolchains/v0.0.22`. The dry run leaves the registry unchanged. To test before publishing, copy the archive and [smoke.mjs](../packages/smoke.mjs) into a fresh directory on each platform, then run the following commands there.

```sh
npm install --ignore-scripts ./code-a-man-bediz-0.0.1.tgz
node smoke.mjs
```

The workspace stays private. Only the staged archive contains the public package manifest. Check the file list in the dry run and confirm the intended registry account with `npm whoami` before publishing.
