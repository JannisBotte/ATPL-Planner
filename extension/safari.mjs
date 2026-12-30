// Builds the planner's user script for Safari on iPad and iPhone (src/safari.ts) into the built site:
//   node extension/safari.mjs [folder]      -> atpl-planner.user.js and atpl-planner.meta.js (for its updates)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? resolve(here, '../dist'));
const { version } = JSON.parse(readFileSync(resolve(here, 'public/manifest.json'), 'utf8'));

async function bundle(entry, define = {}) {
  const r = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    define,
    build: {
      write: false,
      minify: true,
      lib: { entry: resolve(here, `src/${entry}.ts`), name: `atpl_${entry}`, formats: ['iife'], fileName: () => `${entry}.js` },
    },
  });
  return (Array.isArray(r) ? r[0] : r).output[0].code.trim();
}

const SITE = 'https://atpl-planner.web.app/';
const meta = [
  '// ==UserScript==',
  '// @name         ATPL Planner',
  '// @description  Fills in New Test on ATPLQ and hands your results to your ATPL Planner, and only there.',
  `// @version      ${version}`,
  '// @match        https://app.atplquestions.com/*',
  '// @match        https://*.atplquestions.com/*',
  '// @match        https://freetas.ai.studio/*',
  `// @match        ${SITE}*`,
  '// @match        https://jannisbotte.github.io/ATPL-Planner/*',
  '// @inject-into  content',
  '// @run-at       document-start',
  '// @grant        GM.getValue',
  '// @grant        GM.setValue',
  '// @grant        GM.openInTab',
  // only to the planner's own service, for devices used together (src/link.ts), where the page's rules stop a plain request
  '// @grant        GM.xmlHttpRequest',
  `// @updateURL    ${SITE}atpl-planner.meta.js`,
  `// @downloadURL  ${SITE}atpl-planner.user.js`,
  '// ==/UserScript==',
  '',
].join('\n');

const hook = await bundle('hook');
const code = await bundle('safari', {
  chrome: 'globalThis.__atplChrome',
  __SAFARI__: 'true',
  __VERSION__: JSON.stringify(version),
  __HOOK__: JSON.stringify(hook),
});
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, 'atpl-planner.meta.js'), meta);
writeFileSync(resolve(out, 'atpl-planner.user.js'), `${meta}\n${code}\n`);
console.log(`Safari script ${version}: ${Math.round(code.length / 1024)} KB in ${out}`);
