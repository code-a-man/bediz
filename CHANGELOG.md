# Changelog

## 0.0.2

### Rendering and encoding

- Improved PNG filtering and DEFLATE compression for charts, text and other images with large uniform regions. Encoded size can change with the new compression strategy.
- Reduced copying during canvas snapshots, image resizing and worker transfers. Streaming encoders now produce chunks on demand and release the frame on cancellation.
- Added animated GIF encoding, Lottie frame rendering, ICO loading, JPEG orientation handling and PNG and JPEG metadata.
- Added Float16 canvas storage and blending. Fixed brightness filtering of extended channels and preserved solid Display P3 colors on P3 canvases.

### Canvas compatibility

- Added the `@code-a-man/bediz/node-canvas` entry point and `clearAllCache()`.
- Expanded OpenType shaping, bidirectional text, color emoji and variable font support. Fixed accent placement and measurement for supported composed glyphs.
- Fixed `drawCanvas` clipping and negative dimensions. Expanded SVG gradients, patterns, masks, filters and embedded image support.

### Runtime

- Split the native renderer into platform packages. A standard npm install downloads the JavaScript package and one matching native module.
- Lowered the Node.js minimum from 24 to 18. Development tools still require Node.js 24.
- Added build targets for Intel Macs, Linux arm64, Alpine Linux and Windows x64.
- Linux x64 builds require x86-64-v3. Virtual machines must expose these CPU features to the guest.

See the [benchmark results](BENCHMARK.md) and [compatibility notes](COMPATIBILITY.md) for tested configurations and remaining differences.
