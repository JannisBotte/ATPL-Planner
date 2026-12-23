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

/** sw.js: keeps this build's files for offline use; not the PDF reader or the accounts' SDK (loaded and kept only when used). */
const offlineWorker = (): Plugin => ({
  name: 'offline-worker',
  apply: 'build',
  generateBundle(_options, bundle) {
    // accounts' SDK: loaded (and then kept) only by those who sign in
    const accounts = (f: string) => {
      const c = bundle[f];
      return (
        c.type === 'chunk' &&
        c.moduleIds.length > 0 &&
        c.moduleIds.every((id) => /node_modules\/(@firebase|firebase|idb|tslib)\/|src\/sync\/firebase\.ts/.test(id))
      );
    };
    const own = Object.keys(bundle).filter(
      (f) => !f.endsWith('.map') && !/(^|\/)pdf[.-]/.test(f) && !accounts(f) && f !== 'index.html' && f !== 'version.json',
    );
    const files = ['./', ...own.map((f) => `./${f}`), ...PUBLIC_FILES.map((f) => `./${f}`)];
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(`atpl-${BUILD.commit}-${BUILD.builtAt}`, files) });
  },
});

// Served from https://<user>.github.io/ATPL-Planner/, and with SITE_BASE=/ from https://atpl-planner.web.app
export default defineConfig({
  base: process.env.SITE_BASE ?? '/ATPL-Planner/',
  plugins: [react(), versionFile(), offlineWorker()],
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'extension/src/**/*.test.ts'],
  },
});
