import { defineConfig, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';

/** TVs open the page from a file, where module scripts are refused: ship one plain script instead. */
const plainScript: Plugin = {
  name: 'plain-script',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/ crossorigin/g, '') },
};

export default defineConfig({
  root: 'app',
  base: './',
  plugins: [solid(), plainScript],
  build: {
    outDir: '../dist/app', emptyOutDir: true, target: 'chrome79', cssTarget: 'chrome79', modulePreload: false, cssCodeSplit: false, chunkSizeWarningLimit: 1000,
    rollupOptions: { output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: '[name][extname]' } },
  },
  test: { root: '.', environment: 'node', include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
