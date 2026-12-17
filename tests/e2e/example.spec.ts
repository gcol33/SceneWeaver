import { expect, test } from '@playwright/test';
import { covered, isolateArt } from './coverage.ts';
import { openGame } from './game.ts';
import { paths, story } from '../../example/paths.ts';
import { registerTextAudit } from './text-audit.ts';
import { registerNativeParity } from './native-parity.ts';
import { registerPlaythrough } from './playthrough.ts';

registerTextAudit(story);
registerNativeParity(0);
registerPlaythrough(story, paths, ['pier', 'recap']);

test('the bay covers the stage in both orientations', async ({ page }) => {
  await openGame(page);
  await isolateArt(page);
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(portrait => window.sceneweaver?.stage.orientation ===
      (portrait ? 'portrait' : 'landscape'), viewport.width < viewport.height);
    expect(await covered(page)).toBe(true);
  }
});
