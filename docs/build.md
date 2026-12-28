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

## WebAssembly example

The swatch example also runs as a WASI Preview 1 command. It draws the same scene with the Blood rasterizer and writes PNG bytes to standard output. The npm package uses native Node.js modules. It does not include a browser Canvas API.

Install `wasm-ld` or set `BLOOD_WASM_LD` to its path. After fetching dependencies, build both targets and compare their PNGs with Node.js 24.

```sh
mkdir -p .build out
(cd src && blood build swatch.main --opt 3 -o ../.build/swatch)
(cd src && blood build swatch.main --target wasm32-wasip1 --opt 3 -o ../.build/swatch.wasm)
.build/swatch
node --input-type=module >out/surface-wasi.png <<'JS'
import { readFileSync } from 'node:fs'
import { WASI } from 'node:wasi'
const wasi = new WASI({ version: 'preview1' })
const bytes = readFileSync('.build/swatch.wasm')
const { instance } = await WebAssembly.instantiate(bytes, wasi.getImportObject())
process.exitCode = wasi.start(instance)
JS
cmp out/surface.png out/surface-wasi.png
```

## Browser playground

The [live playground](../bindings/wasm/playground.blood) uses a browser module with no WASI imports. With the same compiler and linker, run the following command from the repository root.

```sh
(cd bindings/wasm && blood build playground --target wasm32-unknown-unknown --emit cdylib --opt 3 -o ../../.build/bediz.wasm)
```

Call `__wasm_call_ctors()` once. Choose Ribbon (0), Orbit (1), Terrain (2) or Bloom (3) and an integer scale from 1 to 4. The canvas measures `960 * scale` by `280 * scale` pixels. Allocate the output buffer with `blood_alloc(capacity, 16)` using `capacity = 960 * 280 * scale * scale * 4 + 65536`.

Call `bediz_playground_png(scene, scale, count, amount, width, rgb, transparent, ptr, capacity)`. It returns the PNG byte count or zero on failure. Read from the current `memory.buffer` after rendering, copy the bytes and release the buffer with `blood_free(ptr, capacity)`. The original `bediz_ribbon_png(curves, bend, width, rgb, transparent, ptr, capacity)` still draws a 960 × 280 ribbon.

## Node package

The installed package runs on Node.js 18+. Development and release tooling requires Node.js 24+, pnpm, a C/C++ toolchain, CMake, Make, Perl, curl, tar and either shasum or sha256sum. Install NASM for x64 builds.

The first native build downloads the C sources for libavif 1.4.2 and libaom 3.15.3 from crates.io. The [build script](../bindings/node/build-avif.sh) verifies both SHA-256 checksums before extraction. It caches static libraries under `.build/avif-<target>/`. No Rust toolchain or system AVIF library is required. Set `CMAKE_BUILD_PARALLEL_LEVEL` to limit concurrent compiler jobs (default 4).

Linux builds also use [HarfBuzz 15.2.0](https://github.com/harfbuzz/harfbuzz/releases/tag/15.2.0).
The [Linux build script](../bindings/node/build-harfbuzz.sh) downloads the upstream
archive, verifies its SHA-256 checksum and compiles one C++17 translation unit
with built-in Unicode tables. Install `xz` and `sha256sum` for this step.
The object is cached under `.build/harfbuzz-<target>/` and linked privately
into the addon. Set `BEDIZ_SYSTEM_HARFBUZZ=1` when building from source to
load `libharfbuzz.so.0` on demand instead. This mode falls back to limited
built-in layout if the library is missing. Both modes use optional system
FriBidi for mixed-direction text.

```sh
blood pkg fetch
pnpm --dir packages install --frozen-lockfile
(cd bindings/node && blood check && blood lint)
pnpm --dir packages/bediz lint
npm run test:node
```

The last command rebuilds the host module, checks the TypeScript examples and runs Vitest. Use `npm run build` to rebuild without tests. The root package resolves `bediz` to the local build. Its npm dependencies are for comparisons. Install them with `npm ci` only when running the [benchmarks](../BENCHMARK.md) or upstream fixtures. If npm skips the install script for the Cairo reference, run `npm rebuild canvas --ignore-scripts=false` before benchmarking.

## Check the local package

After building the host module and JavaScript once, run these checks from the repository root. They reuse the files in `packages/bediz/dist/`. Rebuild after changing the source.

```sh
pnpm --dir packages/bediz exec vitest run --maxWorkers=1 --no-file-parallelism
npm run pack:local
```

The first command runs one test file at a time. The second creates a private archive for the current Node.js platform, installs it offline with scripts disabled, and checks both entry points and their TypeScript declarations. The archive and SHA-256 checksum go to `.build/package-check/<target>/`. Release files in `out/` stay untouched.

To use that build in a separate Node.js project, run `npm install /absolute/path/to/code-a-man-bediz-0.0.3.tgz` there. The local archive is private and contains only the host module.

## Native targets

Run these commands from the root of the same revision on every build machine. Each build writes one module to `packages/bediz/dist/`.

- On Apple Silicon, run `MACOSX_DEPLOYMENT_TARGET=26.0 sh bindings/node/build.sh`. For Intel Macs, cross-compile on Apple Silicon with `BEDIZ_ARCH=x64 MACOSX_DEPLOYMENT_TARGET=14.0 sh bindings/node/build.sh`. Use an Apple SDK with x86_64 support.
- On glibc Linux, run `sh bindings/node/build.sh` on x64 and `BLOOD_CPU=generic sh bindings/node/build.sh` on arm64. The staged builds use Debian 12. Both glibc and musl x64 builds require x86-64-v3, including inside virtual machines.
- On macOS or Linux, build Windows x64 with `LLVM_MINGW_ROOT=/path/to/llvm-mingw sh bindings/node/build-windows.sh`. Use an unpacked LLVM-MinGW UCRT toolchain. The build verifies the pinned Node.js import library before linking.

To build Alpine modules, first compile Blood archives on a host with Blood 0.0.22 and LLVM tools. Set `BLOOD_LLVM_BIN` to the directory containing `llvm-ar` if needed.

```sh
mkdir -p .build
for arch in aarch64 x86_64; do
  cpu=generic
  if [ "$arch" = x86_64 ]; then cpu=x86-64-v3; fi
  (cd bindings/node && BLOOD_CPU="$cpu" blood build addon --emit staticlib --opt 3 \
    --target "$arch-unknown-linux-musl" -o "../../.build/$arch-musl.a")
done
```

Copy the matching archive to `.build/` on each Alpine builder. Install `build-base`, `linux-headers`, CMake, Perl, NASM and `xz`. From the project root run `BEDIZ_BLOOD_ARCHIVE="$PWD/.build/$(uname -m)-musl.a" sh bindings/node/build.sh`. This compiles the C adapters and codecs against musl.

## Pack a release

Build all seven modules from the same revision and collect them in `packages/bediz/dist/`. The [packager](../packages/pack.mjs) verifies each binary header, Linux C library and Node-API symbol. It rebuilds the unminified JavaScript, installs the main and host tarballs offline and checks both public entries and their declarations. Set `BEDIZ_BLOOD_DIR` if the toolchain notices are outside `~/.blood/toolchains/v0.0.22`.

```sh
npm run pack:release
cd out/npm/0.0.3
shasum -a 256 -c *.tgz.sha256
```

The main tarball contains JavaScript, declarations, the geometry helper and notices. It pins seven optional packages to the same version. Each contains a single native module and its notices. npm selects the module by OS, CPU and, on Linux, libc. Keep optional dependencies enabled.

Before publication, test in an empty directory with [smoke.mjs](../packages/smoke.mjs) and the two matching archives. For example, on glibc Linux x64 run

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./code-a-man-bediz-0.0.3.tgz ./code-a-man-bediz-linux-x64-gnu-0.0.3.tgz
node smoke.mjs
```

For a single offline archive on the development host, use [pack:local](#check-the-local-package).

### Publication order

1. Make the matching source revision available at the `v0.0.3` GitHub tag referenced in every package's `NOTICE`. Verify the link and the native build inputs before publishing.
2. Check the registry account with `npm whoami`. Extract each tarball into a separate empty directory. From its extracted `package/` directory, run `npm publish . --dry-run --ignore-scripts --access public --tag latest` and compare the file list and integrity with the tested archive.
3. Publish and verify the seven platform packages first. Publish `@code-a-man/bediz` last, once all seven exact versions are available. Keep the workspace manifests private.
4. Test a clean `npm install @code-a-man/bediz@0.0.3` on each target and run `node smoke.mjs` again.
