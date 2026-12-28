import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/legacy/**'],
    // Several headless 60 Hz ALDER simulations exceed Vitest's 5 s default on busy CI/dev hosts.
    testTimeout: 15_000,
  },
})
