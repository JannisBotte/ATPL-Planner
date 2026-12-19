// Builds the Safari bookmark "ATPL Prepare" (src/bookmarklet.ts) into public/atpl-prepare.js:
// one self-contained, minified script that the planner turns into a javascript: bookmark for iPad and iPhone.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: resolve(here, '../public'),
    emptyOutDir: false,
    lib: { entry: resolve(here, 'src/bookmarklet.ts'), name: 'atpl_prepare', formats: ['iife'], fileName: () => 'atpl-prepare.js' },
    minify: true,
  },
});
