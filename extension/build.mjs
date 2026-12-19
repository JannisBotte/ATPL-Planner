// Builds each extension script as a self-contained IIFE (content scripts cannot be ES modules).
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../dist-extension');
const entries = ['atplq', 'freetas', 'hook', 'planner', 'popup', 'background', 'atplqPrepare'];

for (const [i, name] of entries.entries()) {
  await build({
    configFile: false,
    publicDir: i === 0 ? resolve(here, 'public') : false,
    logLevel: 'warn',
    build: {
      outDir: out,
      emptyOutDir: i === 0,
      lib: { entry: resolve(here, `src/${name}.ts`), name: `atpl_${name}`, formats: ['iife'], fileName: () => `${name}.js` },
      minify: false,
    },
  });
}
console.log(`Extension built in ${out}`);
