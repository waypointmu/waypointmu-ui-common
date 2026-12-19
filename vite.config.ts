/// <reference types="vitest" />
// The common UI is not an app: this only runs its tests.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const at = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'zustand'],
    alias: [
      { find: /^@packages\//, replacement: at('./packages/') },
      { find: /^wp-screenreader$/, replacement: at('./packages/wp-screenreader/src/index.ts') },
      { find: /^wp-screenreader\/(.+)$/, replacement: at('./packages/wp-screenreader/src/') + '$1.ts' },
      { find: /^wp-mudart-render\/(.+)$/, replacement: at('./packages/wp-mudart-render/src/') + '$1.ts' },
    ],
  },
  test: { environment: 'jsdom', globals: true, setupFiles: ['tests/setup.ts'], include: ['tests/**/*.test.{ts,tsx}', 'packages/wp-screenreader/tests/**/*.test.{ts,tsx}'] },
});
