import { defineConfig } from 'vitest/config';
import { sourceAliases } from '../../scripts/vitest-source-aliases.mjs';

// Test against core's and driver's source so `pnpm test` never needs a fresh
// build of either.
export default defineConfig({
  resolve: {
    alias: sourceAliases('packages/core', 'packages/driver'),
  },
});
