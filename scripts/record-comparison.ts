/**
 * Records the same text block in the old Andi game and in SceneWeaver.
 *
 * In the old game the typewriter rewrites the paragraph on every character, so
 * a word that starts at the end of a line moves to the next line once it has
 * grown too long. The script measures those moves while it records, prints
 * them, and writes a video and a GIF of each engine to docs/media/.
 *
 * Usage: npm run build && node scripts/record-comparison.ts [scene id] [path to andi-escape-from-rennweg]
 * Needs ffmpeg on the PATH for the GIFs.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { installJumpWatcher, type Jump } from './jump-watcher.ts';
import { serveFolder } from './static-server.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sceneId = process.argv[2] ?? 'ANNA_defeat';
const andiRoot = resolve(process.argv[3] ?? join(here, '..', '..', 'andi-escape-from-rennweg'));
const distRoot = join(here, '..', 'dist');
const mediaDir = join(here, '..', 'docs', 'media');
const VIEWPORT = { width: 1280, height: 720 };
/** Pause on the finished text before the recording ends. */
const TAIL_MS = 1200;

async function record(browser: Browser, name: string, play: (page: Page) => Promise<void>): Promise<void> {
  const videoDir = mkdtempSync(join(tmpdir(), 'sceneweaver-video-'));
  const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: videoDir, size: VIEWPORT } });
  const page = await context.newPage();
  await play(page);
  await page.waitForTimeout(TAIL_MS);
  await context.close();
  const video = await page.video()?.path();
  if (video === undefined) throw new Error('No video was recorded');
  const webm = join(mediaDir, `${name}.webm`);
  copyFileSync(video, webm);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', webm,
    '-vf', 'fps=20,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse',
    join(mediaDir, `${name}.gif`),
  ]);
  console.log(`wrote ${webm} and .gif`);
}

mkdirSync(mediaDir, { recursive: true });
const oldGame = await serveFolder(andiRoot);
const newDemo = await serveFolder(distRoot);
const browser = await chromium.launch();

await record(browser, 'old-andi-word-jump', async (page) => {
  await page.addInitScript(installJumpWatcher);
  await page.goto(`${oldGame.url}/?scene=${sceneId}`);
  await page.waitForSelector('#story-output .typewriter-complete', { timeout: 30000 });
  const jumps = await page.evaluate(() => (window as unknown as { __jumps: Jump[] }).__jumps);
  const lines = jumps.map(
    (jump) =>
      `${(jump.at / 1000).toFixed(2)} s: ${jump.moved} characters from index ${jump.firstMoved} moved ${jump.dy} px, after "…${jump.typed.slice(-48)}"`,
  );
  console.log(`old game, scene ${sceneId}: ${jumps.length} typewriter steps moved characters that were already on screen`);
  for (const line of lines) console.log(`  ${line}`);
  writeFileSync(
    join(mediaDir, 'old-andi-word-jump.txt'),
    `Scene ${sceneId}, first text block, old Andi game at ${VIEWPORT.width}x${VIEWPORT.height}.\n` +
      `Typewriter steps after which characters already on screen had changed line (time since page load):\n` +
      `${lines.join('\n')}\n`,
  );
});

await record(browser, 'new-sceneweaver-same-block', async (page) => {
  await page.goto(`${newDemo.url}/?theme=70s&fresh=1`);
  await page.waitForFunction(() => window.sceneweaver !== undefined);
  const pageCount = await page.evaluate((scene) => {
    const { game } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    const blocks = game.context.story.scenes[scene]?.variants[0] ?? [];
    game.load(game.previewState(scene, blocks, 0));
    return game.context.pages(blocks[0] as string).length;
  }, sceneId);
  for (let index = 0; index < pageCount; index++) {
    await page.waitForFunction(() => window.sceneweaver?.game.model.revealing === false);
    if (index + 1 < pageCount) {
      await page.waitForTimeout(TAIL_MS);
      await page.evaluate(() => window.sceneweaver?.game.dispatch({ type: 'advance' }));
    }
  }
});

await browser.close();
oldGame.close();
newDemo.close();
