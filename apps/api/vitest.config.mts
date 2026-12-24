import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' }, jsc: { target: 'es2022', parser: { syntax: 'typescript', decorators: true }, transform: { legacyDecorator: true, decoratorMetadata: true } } })],
  oxc: false as never,
  test: {
    include: ['test/**/*.test.ts'], globalSetup: ['test/global-setup.ts'], fileParallelism: false,
    testTimeout: 20_000, hookTimeout: 40_000,
    coverage: { provider: 'v8', include: ['src/**'], exclude: ['src/tools/**', 'src/main.ts', 'src/worker.ts', 'src/db/seed.ts', 'src/db/setup.ts'] },
  },
});
