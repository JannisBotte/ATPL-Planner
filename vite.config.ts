import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Served from https://<user>.github.io/ATPL-Planner/
export default defineConfig({
  base: '/ATPL-Planner/',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'extension/src/**/*.test.ts'],
  },
});
