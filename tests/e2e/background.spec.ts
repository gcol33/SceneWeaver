import { expect, test, type Page } from '@playwright/test';
import { present, screens, windows } from '../support/screens.ts';
import { openGame } from './game.ts';
import { THEME_IDS } from './matrix.ts';

/** Leave only the scene image over a backing colour, including behind every panel. */
async function isolateArt(page: Page) {
  await page.addStyleTag({ content: `
    .sw-stage > :not(.sw-background), .sw-stage::before, .sw-stage::after,
    .sw-background::before, .sw-background::after { display: none !important }
    .sw-stage { background: var(--probe) !important }
    .sw-background { background-color: transparent !important }
  ` });
}

async function covered(page: Page) {
  await page.evaluate(async () => {
    const { game, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    const layer = stage.element.querySelector('.sw-background');
    const source = game.model.background;
    if (!layer || !source) throw new Error('Missing scene background');
    const image = new Image();
    image.src = 'game/' + source;
    const style = getComputedStyle(layer);
    if (style.backgroundImage !== 'url("' + image.src + '")') throw new Error('Expected ' + image.src);
    if (style.filter.includes('blur(')) throw new Error('Blurred scene background');
    await image.decode();
  });
  const paint = async (color: string) => {
    await page.evaluate(value => document.documentElement.style.setProperty('--probe', value), color);
    return page.screenshot();
  };
  const black = await paint('black');
  return black.equals(await paint('white'));
}

for (const viewport of windows) {
  test.describe('stage coverage at ' + viewport.width, () => {
    test.use({ viewport });

    for (const theme of THEME_IDS) {
      test(theme + ' covers the stage with scene art on every screen', async ({ page }) => {
        await openGame(page, { theme, seed: 3 });
        await isolateArt(page);
        for (const screen of screens) {
          await page.evaluate(present, screen);
          expect(await covered(page), screen).toBe(true);
        }
        for (const scene of ['credits', 'dnd_group_battle']) {
          await page.evaluate(id => {
            const { game } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
            game.load(game.sceneState(id));
            while (game.state.run.phase === 'text') game.dispatch({ type: 'advance' });
          }, scene);
          expect(await covered(page), scene).toBe(true);
        }
      });
    }
  });
}

test('coverage detects a shifted fighter even behind the interface', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGame(page, { theme: 'finalfantasy', seed: 3 });
  await page.evaluate(present, 'dnd' as const);
  await isolateArt(page);
  await page.addStyleTag({ content: '.sw-stage .sw-background { background-position: 284px -108px; background-size: 1990px auto }' });
  expect(await covered(page)).toBe(false);
});
