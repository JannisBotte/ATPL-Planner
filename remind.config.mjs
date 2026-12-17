// Builds the reminder job (src/push/send.ts) into one file for Node: npm run build:remind
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'src/push/send.ts',
    outDir: 'dist-remind',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'send.mjs' } },
  },
  ssr: { noExternal: true },
});
