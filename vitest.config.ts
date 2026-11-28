import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    // Some tests simulate thousands of full hands; CI runners are slower than dev machines.
    testTimeout: 30_000,
  },
});
