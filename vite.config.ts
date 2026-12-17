import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { BUILD } from './build-info.mjs';
import { swSource } from './service-worker.mjs';

const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) });
  },
});

/** Files from public/ the app shell needs offline (the rest are icons for installing). */
const PUBLIC_FILES = ['manifest.webmanifest', 'logo.svg', 'favicon.png', 'apple-touch-icon.png', 'icon-192.png'];

/** sw.js: keeps this build's files for offline use; not the PDF reader (loaded and kept only when a PDF is imported). */
const offlineWorker = (): Plugin => ({
  name: 'offline-worker',
  apply: 'build',
  generateBundle(_options, bundle) {
    const own = Object.keys(bundle).filter(
      (f) => !f.endsWith('.map') && !/(^|\/)pdf[.-]/.test(f) && f !== 'index.html' && f !== 'version.json',
    );
    const files = ['./', ...own.map((f) => `./${f}`), ...PUBLIC_FILES.map((f) => `./${f}`)];
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(`atpl-${BUILD.commit}-${BUILD.builtAt}`, files) });
  },
});

// Served from https://<user>.github.io/ATPL-Planner/
export default defineConfig({
  base: '/ATPL-Planner/',
  plugins: [react(), versionFile(), offlineWorker()],
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'extension/src/**/*.test.ts'],
  },
});
