import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, UserConfig } from 'vite';
import type { Game } from './compiler/node.ts';
import { sceneweaverGame } from './compiler/vite-plugin.ts';
import { THEMES } from './theme/themes.ts';

const root = dirname(fileURLToPath(import.meta.resolve('sceneweaver/package.json')));
export const fontRoot = join(root, 'public');

/** Inline modules can run from disk without a cross-origin script request. */
function standalone(): Plugin {
  return {
    name: 'sceneweaver:standalone',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, { bundle }) {
      const entry = Object.values(bundle ?? {}).find(chunk => chunk.type === 'chunk' && chunk.isEntry);
      if (entry?.type !== 'chunk') throw new Error('Missing game entry');
      if (bundle) Reflect.deleteProperty(bundle, entry.fileName);
      return html.replace('stylesheet" crossorigin', 'stylesheet"').replace(/<script type="module"[^>]*><\/script>/, () =>
        '<script type="module">' + entry.code.replaceAll('</script', '<\\/script') + '</script>');
    },
  };
}

export function gameConfig(game: Game, entry = join(root, 'lib/src/app/main.js')): UserConfig {
  return {
    publicDir: fontRoot,
    base: './',
    // HarfBuzz loads the Node module loader only in Node. Browser builds embed its WASM.
    define: { process: 'undefined' },
    optimizeDeps: { exclude: ['sceneweaver'] },
    resolve: { alias: { '/sceneweaver.js': entry } },
    plugins: [sceneweaverGame(game, THEMES), standalone()],
    build: {
      target: 'es2023',
      assetsInlineLimit: file => file.endsWith('.wasm') ? true : undefined,
      modulePreload: false,
      chunkSizeWarningLimit: 5120,
      rolldownOptions: { external: ['module'], output: { format: 'es', codeSplitting: false } },
    },
  };
}
