import { readFileSync, cpSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import type { Theme } from '../theme/theme.ts';
import { checkThemeFits } from '../check/node.ts';
import { formatDiagnostic } from './diagnostics.ts';
import { buildGame, type Game, type GameBuild } from './node.ts';

/** The compiled story and the font coverage: what the game runs on. */
const GAME_ID = 'virtual:sceneweaver/game';
/** Every text the player can see, with its origin: what the text fit check reads. */
const TEXTS_ID = 'virtual:sceneweaver/texts';
const VIRTUAL_IDS = [GAME_ID, TEXTS_ID];
const resolved = (id: string): string => `\0${id}`;

/** URL folder, next to the page, that game assets are served and built under. */
const ASSET_PREFIX = 'game';

const MIME: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/**
 * Compiles the game into the modules `virtual:sceneweaver/game` and
 * `virtual:sceneweaver/texts`.
 *
 * In the dev server the game's scene files are watched and a change
 * recompiles the story and reloads the page; its assets are served in place.
 * In a build, compile errors fail the build and the assets the story names
 * are copied next to the page.
 */
export function sceneweaverGame(game: Game, themes: readonly Theme[]): Plugin {
  let building = false;
  let publicDir = '';
  let outDir = '';
  /** The compilation of the scene files as they are now; null after any of them changed. */
  let current: GameBuild | null = null;
  const scenesDir = resolve(game.root, game.config.scenesDir);

  return {
    name: 'sceneweaver:game',

    configResolved(config) {
      building = config.command === 'build';
      publicDir = config.publicDir;
      outDir = resolve(config.root, config.build.outDir);
    },

    resolveId(id) {
      return VIRTUAL_IDS.includes(id) ? resolved(id) : null;
    },

    load(id) {
      if (id !== resolved(GAME_ID) && id !== resolved(TEXTS_ID)) return null;
      if (current === null) {
        current = buildGame(game, themes, publicDir);
        if (building && current.story) {
          const problems = checkThemeFits(current.texts, themes, current.fontCoverage, publicDir);
          if (problems.length) this.error(problems.map(formatDiagnostic).join('\n'));
          console.log(current.texts.length, 'texts,', themes.length, 'themes, 0 fit errors');
        }
        for (const diagnostic of current.diagnostics) {
          if (diagnostic.severity === 'warning') this.warn(formatDiagnostic(diagnostic));
        }
      }
      if (current.story === null) {
        const errors = current.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
        this.error(`The story has ${errors.length} error(s):\n${errors.map(formatDiagnostic).join('\n')}`);
      }
      if (id === resolved(TEXTS_ID)) return `export const texts = ${JSON.stringify(current.texts)};\n`;
      const files = Object.fromEntries(Object.keys(current.fontCoverage).map(url =>
        [url, readFileSync(resolve(publicDir, url)).toString('base64')]));
      return `export const diskFonts = ${JSON.stringify(files)};\nexport const story = ${JSON.stringify(current.story)};\nexport const fontCoverage = ${JSON.stringify(current.fontCoverage)};\n`;
    },

    configureServer(server) {
      server.watcher.add(scenesDir);
      const onSceneChange = (file: string): void => {
        if (!resolve(file).startsWith(scenesDir + sep)) return;
        current = null;
        for (const id of VIRTUAL_IDS) {
          const module = server.moduleGraph.getModuleById(resolved(id));
          if (module !== undefined) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', onSceneChange);
      server.watcher.on('add', onSceneChange);
      server.watcher.on('unlink', onSceneChange);

      server.middlewares.use(`/${ASSET_PREFIX}`, (request, response, next) => {
        const path = decodeURIComponent((request.url ?? '').split('?')[0] as string);
        const file = resolve(game.root, `.${path}`);
        const mime = MIME[extname(file).toLowerCase()];
        if (!file.startsWith(resolve(game.root) + sep) || mime === undefined || !existsSync(file) || !statSync(file).isFile()) {
          next();
          return;
        }
        response.setHeader('Content-Type', mime);
        response.setHeader('Content-Length', statSync(file).size);
        createReadStream(file).pipe(response);
      });
    },

    writeBundle() {
      if (current === null) return;
      for (const asset of current.assets) {
        const target = join(outDir, ASSET_PREFIX, asset);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(game.root, asset), target);
      }
    },
  };
}
