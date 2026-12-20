// Dev server of the inspection harness only: the real App on the mock engine, with the accessible shell loaded as the app loads it.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const at = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: at('.'),
  plugins: [react()],
  publicDir: at('../../public'),
  cacheDir: at('../../node_modules/.vite-a11y-inspect'),
  resolve: {
    dedupe: ['react', 'react-dom', 'zustand'],
    alias: [
      { find: /^@common\//, replacement: at('../../src/') },
      { find: /^@packages\//, replacement: at('../../packages/') },
      { find: /^wp-screenreader$/, replacement: at('../../packages/wp-screenreader/src/index.ts') },
      { find: /^wp-screenreader\/(.+)$/, replacement: at('../../packages/wp-screenreader/src/') + '$1.ts' },
      { find: /^wp-mudart-render\/(.+)$/, replacement: at('../../packages/wp-mudart-render/src/') + '$1.ts' },
    ],
  },
  // node_modules may be a link to another checkout's (a git worktree): the files it leads to are served too
  server: { fs: { allow: [at('../..'), realpathSync(at('../../node_modules'))] }, hmr: false },
  logLevel: 'error',
});
