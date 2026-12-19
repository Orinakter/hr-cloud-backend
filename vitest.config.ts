import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    fileParallelism: true,
    maxWorkers: 6,
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
