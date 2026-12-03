import { defineConfig } from 'vitest/config';
import { sourceAliases } from '../../scripts/vitest-source-aliases.mjs';

// Test against core's source so `pnpm test` never needs a fresh core build.
export default defineConfig({
  resolve: {
    alias: sourceAliases('packages/core'),
  },
});
