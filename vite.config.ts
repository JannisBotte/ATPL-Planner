import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { BUILD } from './build-info.mjs';

const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) });
  },
});

// Served from https://<user>.github.io/ATPL-Planner/
export default defineConfig({
  base: '/ATPL-Planner/',
  plugins: [react(), versionFile()],
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'extension/src/**/*.test.ts'],
  },
});
