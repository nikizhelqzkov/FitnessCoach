import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/web-family/src/**/*.test.ts'],
    environment: 'node',
  },
});
