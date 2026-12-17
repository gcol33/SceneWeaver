import { expect, test } from '@playwright/test';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import { RuntimeRegistry, type GameContext } from '../../src/game/context.ts';
import { moduleNotice, PLAY_AGAIN_LABEL, START_OVER_LABEL } from '../../src/view/strings.ts';
import { explore } from '../support/explore.ts';
import { auditInPage } from './audit.ts';
import { compiledStory, openGame } from './game.ts';
import { THEME_IDS, auditRequest } from './matrix.ts';

const story = compiledStory();
/** Which choices lead where does not depend on how text is paged, so one page per block will do here. */
const context: GameContext = {
  story,
  modules: new RuntimeRegistry(MODULE_RUNTIMES),
  pages: () => [{ lines: [], glyphCount: 0, timeline: { revealAt: [], holds: [] } }],
};
/** The shortest way from the intro to every ending and every module notice the modules of this build let play reach. */
const { paths } = explore(context, [1, 2, 3, 4, 5, 6, 7, 8], { detail: 'full', playAgain: true });

const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
];

test('play reaches endings and module notices', () => {
  expect(paths.filter((path) => path.stop.kind === 'ending').length).toBeGreaterThanOrEqual(4);
  expect(paths.filter((path) => path.stop.kind === 'dead-end')).toEqual([]);
});

paths.forEach((path, index) => {
  // Themes rotate over the paths; every path is played in both orientations.
  const theme = THEME_IDS[index % THEME_IDS.length] as string;
  for (const viewport of WINDOWS) {
    test(`from the intro to ${path.stop.kind} ${path.stop.scene} in ${path.choices.length} choices (${theme}, ${viewport.width}x${viewport.height})`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await openGame(page, { theme, seed: path.seed });
      const request = auditRequest({ path: path.choices }, testInfo.project.name);
      const report = await page.evaluate(auditInPage, request);
      testInfo.annotations.push({ type: 'playthrough', description: `${report.scenes.length} scenes, ${report.pages} pages audited, ${report.rectChecks} glyph rects read` });
      console.log(`playthrough ${testInfo.project.name} ${path.stop.scene} ${viewport.width}x${viewport.height}: ${report.scenes.length} scenes, ${report.pages} pages, ${report.frames} frames, ${report.rectChecks} rects`);

      expect(report.failures).toEqual([]);
      expect(report.scenes).toEqual(path.scenes);
      expect(report.pages).toBeGreaterThan(0);
      expect(report.end).toEqual({ scene: path.stop.scene, phase: path.stop.kind, pendingModule: path.stop.module });

      const shownButtons = page.locator('[data-slot^="choice-"][data-shown="true"]');
      if (path.stop.kind === 'module') {
        await expect(page.locator('[data-slot="notice"]')).toHaveAttribute('data-shown', 'true');
        expect(await page.evaluate(() => window.sceneweaver?.game.model.notice)).toBe(moduleNotice(path.stop.module as string));
        expect(await page.evaluate(() => window.sceneweaver?.game.model.choices.map((choice) => choice.label))).toEqual([START_OVER_LABEL]);
        await shownButtons.click();
        expect(await page.evaluate(() => window.sceneweaver?.game.state.run.scene)).toBe(story.start);
      } else {
        const ending = story.scenes[path.stop.scene]?.ending;
        const labels = await page.evaluate(() => window.sceneweaver?.game.model.choices.map((choice) => choice.label));
        if (ending?.restart === true) {
          expect(await page.evaluate(() => window.sceneweaver?.game.model.endingTitle)).toBe(ending.title ?? story.defaultEndingTitle);
          await expect(page.locator('[data-slot="endingTitle"]')).toHaveAttribute('data-shown', 'true');
          expect(labels).toEqual([PLAY_AGAIN_LABEL]);
          await shownButtons.click();
          expect(await page.evaluate(() => window.sceneweaver?.game.state.run.scene)).toBe(story.restart);
        } else {
          expect(labels).toEqual([]);
        }
      }
    });
  }
});
