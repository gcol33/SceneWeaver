import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { build, createServer, type ViteDevServer } from 'vite';
import type { Game } from '../../src/compiler/node.ts';
import { sceneweaverGame } from '../../src/compiler/vite-plugin.ts';
import { THEMES } from '../../src/theme/themes.ts';
import { FIXTURE_CONFIG, scene } from '../support/game-fixture.ts';

/** Holds the site (the Vite root), the game beside it, and a file that belongs to neither. */
const sandbox = mkdtempSync(join(tmpdir(), 'sceneweaver-plugin-'));
const root = join(sandbox, 'site');
const game: Game = { root: join(sandbox, 'game'), config: FIXTURE_CONFIG };
const sceneFile = join(game.root, 'scenes', 'start.md');
mkdirSync(join(game.root, 'scenes'), { recursive: true });
mkdirSync(join(game.root, 'assets', 'bg'), { recursive: true });
writeFileSync(join(game.root, 'assets', 'bg', 'room.png'), 'image');
writeFileSync(join(game.root, 'assets', 'bg', 'unused.png'), 'image');
mkdirSync(root);
writeFileSync(join(sandbox, 'secret.png'), 'secret');
writeFileSync(join(root, 'index.html'), '<!doctype html><script type="module" src="/main.js"></script>');
writeFileSync(join(root, 'main.js'), "import { story } from 'virtual:sceneweaver/game';\ndocument.title = story.title;\n");

const viteOptions = {
  configFile: false as const,
  root,
  publicDir: resolve('public'),
  logLevel: 'silent' as const,
  plugins: [sceneweaverGame(game, THEMES)],
};

let server: ViteDevServer | undefined;
afterAll(async () => {
  await server?.close();
  rmSync(sandbox, { recursive: true, force: true });
});

async function moduleCode(id: string): Promise<string> {
  const result = await (server as ViteDevServer).transformRequest(id);
  return result?.code ?? '';
}

/** Waits until the dev server serves a game module for which `accept` holds. */
async function waitForGame(accept: (code: string) => boolean): Promise<string> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const code = await moduleCode('virtual:sceneweaver/game').catch((error: unknown) => `ERROR ${String(error)}`);
    if (accept(code)) return code;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error('The dev server did not serve the expected game module');
}

describe('the Vite plugin', () => {
  it('serves the compiled story and the texts, and recompiles when a scene file changes', async () => {
    writeFileSync(sceneFile, scene('id: start\nbg: room.png', 'First version.'));
    server = await createServer({ ...viteOptions, server: { port: 0, host: '127.0.0.1' } });
    await server.listen();

    expect(await moduleCode('virtual:sceneweaver/game')).toContain('First version.');
    expect(await moduleCode('virtual:sceneweaver/game')).toContain('export const fontCoverage');
    expect(await moduleCode('virtual:sceneweaver/texts')).toContain('"what":"block 1"');

    writeFileSync(sceneFile, scene('id: start\nbg: room.png', 'Second version.'));
    expect(await waitForGame((code) => code.includes('Second version.'))).not.toContain('First version.');
  });

  it('serves game assets in place under game/', async () => {
    const address = (server as ViteDevServer).resolvedUrls?.local[0] as string;
    const found = await fetch(`${address}game/assets/bg/room.png`);
    expect(found.status).toBe(200);
    expect(found.headers.get('content-type')).toBe('image/png');
    expect(await found.text()).toBe('image');
    expect((await fetch(`${address}game/scenes/start.md`)).headers.get('content-type')).not.toBe('image/png');
    const outside = await fetch(`${address}game/..%2Fsecret.png`);
    expect(await outside.text()).not.toBe('secret');
  });

  it('reports story errors with file and line in place of the module', async () => {
    writeFileSync(sceneFile, scene('id: start\nbg: lost.png', 'Text.\n\n### Choices\n\n- Go → nowhere'));
    const message = await waitForGame((code) => code.startsWith('ERROR'));
    expect(message).toContain('The story has 2 error(s)');
    expect(message).toContain('scenes/start.md:3: error: background file "lost.png" does not exist');
    expect(message).toContain('scenes/start.md:10: error: choice 1 target "nowhere" is not a scene');
  });

  it('a build fails on story errors', async () => {
    await expect(build({ ...viteOptions, build: { outDir: join(root, 'dist-bad'), emptyOutDir: true } })).rejects.toThrow(/The story has 2 error\(s\)/);
  });

  it('a build bundles the story and copies exactly the assets the story names', async () => {
    writeFileSync(sceneFile, scene('id: start\nbg: room.png', 'Built version.'));
    const outDir = join(root, 'dist');
    await build({ ...viteOptions, build: { outDir, emptyOutDir: true, copyPublicDir: false } });
    expect(readFileSync(join(outDir, 'game', 'assets', 'bg', 'room.png'), 'utf8')).toBe('image');
    expect(existsSync(join(outDir, 'game', 'assets', 'bg', 'unused.png'))).toBe(false);
    expect(existsSync(join(outDir, 'game', 'scenes'))).toBe(false);
  });
});
