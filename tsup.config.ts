import { defineConfig } from 'tsup'

// ESM build with type declarations. Dependencies stay external: the host project installs them once.
// A second, browser-safe entry (e.g. src/report.ts) can be added here when the agent needs one.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  dts: true,
  clean: true,
  sourcemap: true,
})
