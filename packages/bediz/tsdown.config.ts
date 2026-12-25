import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/worker.ts'],
  format: 'cjs',
  dts: true,
  shims: true,
  clean: false,
  minify: false,
  hash: false,
  // Keep the original geometry module and its attribution intact.
  deps: { neverBundle: [/vendor\/geometry\.cjs$/] },
})
