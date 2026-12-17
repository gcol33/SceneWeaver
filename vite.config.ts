import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { andiGame } from './games/andi.ts';
import { sceneweaverGame } from './src/compiler/vite-plugin.ts';
import { THEMES } from './src/theme/themes.ts';

/** Inline modules can run from disk without a cross-origin script request. */
function standalone(): Plugin {
  return {
    name: 'sceneweaver:standalone',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, { bundle }) {
      const entry = Object.values(bundle ?? {}).find(chunk => chunk.type === 'chunk' && chunk.isEntry);
      if (entry?.type !== 'chunk') throw new Error('Missing game entry');
      return html.replace('stylesheet" crossorigin', 'stylesheet"').replace(/<script type="module"[^>]*><\/script>/, () =>
        '<script type="module">' + entry.code.replaceAll('</script', '<\\/script') + '</script>');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [sceneweaverGame(andiGame, THEMES), standalone()],
  build: {
    target: 'es2023',
    assetsInlineLimit: file => file.endsWith('.wasm') ? true : undefined,
    modulePreload: false,
    rolldownOptions: {

      output: { format: 'es', codeSplitting: false },
    },
  },
  server: { port: 5173, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
