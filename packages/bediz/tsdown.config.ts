import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/node-canvas.ts', 'src/worker.ts'],
  format: 'cjs',
  target: 'node18',
  dts: true,
  shims: true,
  clean: false,
  minify: false,
  hash: false,
  // Both public entries share the same canvas classes and font registry.
  outputOptions: {
    chunkFileNames: ({ moduleIds }) =>
      moduleIds.some((id) => /[/\\]canvas[/\\]canvas(\.d)?\.ts$/.test(id)) ? 'core.cjs' : '[name].cjs',
  },
  // Keep the original geometry module and its attribution intact.
  deps: { neverBundle: [/vendor\/geometry\.cjs$/] },
})
