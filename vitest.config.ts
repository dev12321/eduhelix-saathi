import { defineConfig } from 'vitest/config';
import path from 'node:path';
import os from 'node:os';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname) } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // A fresh folder per run: the database (progress, simulation library) never leaks between runs.
    env: { DATA_DIR: path.join(os.tmpdir(), `saathi-test-${process.pid}-${Date.now()}`), SAATHI_EMBED: 'off', SAATHI_LIVE: 'off' },
  },
});
