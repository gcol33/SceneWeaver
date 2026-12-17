import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Chrome refuses module scripts on file:// pages, so the built page loads its
 * single bundle as a classic deferred script and the dist folder opens straight
 * from disk.
 */
function classicScriptTag(): Plugin {
  return {
    name: 'sceneweaver:classic-script-tag',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.replace(/<script type="module" crossorigin/g, '<script defer');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [classicScriptTag()],
  build: {
    target: 'es2023',
    modulePreload: false,
    rollupOptions: {
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
