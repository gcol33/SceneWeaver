import type { Story } from '../../src/story/types.ts';
import { expect, test } from '@playwright/test';
import { PLAY_AGAIN_LABEL } from '../../src/view/strings.ts';
import type { PlayPath } from '../support/explore.ts';
import { auditInPage } from './audit.ts';
import { openGame } from './game.ts';
import { THEME_IDS, auditRequest } from './matrix.ts';

export function registerPlaythrough(story: Story, paths: PlayPath[], restartScenes: string[]) {

  const WINDOWS = [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ];

  test('play covers every ending', () => {
    const endings = Object.values(story.scenes).filter(s => s.ending).map(s => s.id);
    expect([...new Set(paths.map(p => p.stop.scene))].sort()).toEqual(endings.sort());
  });

  paths.forEach((path, index) => {
    // Themes rotate over the paths; every path is played in both orientations.
    const theme = THEME_IDS[index % THEME_IDS.length] as string;
    for (const viewport of WINDOWS) {
      test(`from the intro to ${path.stop.scene} in ${path.choices.length} choices (${theme}, ${viewport.width}x${viewport.height})`, async ({ page }, testInfo) => {
        await page.setViewportSize(viewport);
        await openGame(page, { theme, seed: path.seed });
        const request = auditRequest({ path: path.choices });
        const report = await page.evaluate(auditInPage, request);
        testInfo.annotations.push({ type: 'playthrough', description: `${report.scenes.length} scenes, ${report.pages} pages audited, ${report.rectChecks} glyph rects read` });
        console.log(`playthrough ${testInfo.project.name} ${path.stop.scene} ${viewport.width}x${viewport.height}: ${report.scenes.length} scenes, ${report.pages} pages, ${report.frames} frames, ${report.messages} messages, ${report.rectChecks} rects`);

        expect(report.failures).toEqual([]);
        expect(report.scenes).toEqual(path.scenes);
        expect(report.pages).toBeGreaterThan(0);
        expect(report.end).toEqual({ scene: path.stop.scene, phase: path.stop.kind, pendingModule: path.stop.module });

        const shownButtons = page.locator('[data-slot^="choice-"][data-shown="true"]');
        const ending = story.scenes[path.stop.scene]?.ending;
        const labels = await page.evaluate(() => window.sceneweaver?.game.model.choices.map((choice) => choice.label));
        if (ending?.restart === true) {
          expect(await page.evaluate(() => window.sceneweaver?.game.model.endingTitle)).toBe(ending.title ?? story.defaultEndingTitle);
          await expect(page.locator('[data-slot="endingTitle"]')).toHaveAttribute('data-shown', 'true');
          expect(labels).toEqual([PLAY_AGAIN_LABEL]);
          await shownButtons.click();
          expect(restartScenes).toContain(await page.evaluate(() => window.sceneweaver?.game.state.run.scene));
        } else {
          expect(labels).toEqual([]);
        }
      });
    }
  });
}
