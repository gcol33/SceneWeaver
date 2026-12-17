import { expect, test } from '@playwright/test';
import { openGame } from './game.ts';

declare global {
  interface Window {
    samples: number;
    shifts: string[];
  }
}

function record() {
  const { stage, clock } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
  const elements = [...stage.element.querySelectorAll<HTMLElement>('.sw-slot,.sw-card,.sw-meter,.sw-background,.sw-menu')];
  const rect = (element: HTMLElement) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return [x, y, width, height].join('/');
  };
  const initial = elements.map(rect);
  window.samples = 0;
  window.shifts = [];
  const capture = () => {
    window.samples++;
    elements.forEach((element, i) => {
      if (!element.isConnected || rect(element) !== initial[i]) {
        window.shifts.push(String(window.samples) + ' ' + (element.dataset.slot ?? element.className));
      }
    });
    requestAnimationFrame(capture);
  };
  capture();
  clock.resume();
}

export function registerInteraction<S extends string>(screens: readonly S[], windows: readonly {width: number; height: number}[], present: (scene: S) => void) {
  for (const viewport of windows) {
    for (const screen of screens) {
      test(screen + ' holds every panel steady during input at ' + viewport.width, async ({ page }) => {
        await page.setViewportSize(viewport);
        await openGame(page, { theme: 'snes' });
        await page.evaluate(present as (scene: string) => void, screen);
        const slot = (name: string) => page.locator('[data-slot="' + name + '"]');
        const reading = screen === 'title' || screen === 'dialogue';
        const fighting = ['dnd', 'pokemon', 'exp33', 'dice'].includes(screen);
        const target = screen === 'files' ? 'file-1' : reading ? 'story'
          : screen === 'ending' || screen === 'choices' ? 'choice-0' : 'control-0';
        if (reading) await page.evaluate(() => {
          const { game } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
          game.load(game.state);
        });
        await page.evaluate(record);
        const box = await slot(target).boundingBox();
        if (!box) throw new Error('Missing target ' + target);
        await slot(target).hover({ position: { x: 2, y: Math.floor(box.height / 2) } });
        await page.mouse.move(2, 2, { steps: 5 });
        await slot(target).click();
        if (fighting) {
          await expect(slot('die-0')).toBeVisible();
          await slot('control-5').hover();
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          await page.mouse.click(viewport.width / 2, viewport.height / 2);
          await page.waitForFunction(() => {
            const { game, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
            return stage.element.querySelector('[data-slot="die-0"]')?.textContent === String(game.model.screen?.battle?.rolls[0]);
          });
        } else if (screen === 'files') {
          await slot('file-8').hover();
          await slot('file-2').click();
        }
        await page.keyboard.press('Tab');
        const settled = await page.evaluate(() => window.samples);
        await page.waitForFunction(n => window.samples >= n + 4, settled);
        expect(await page.evaluate(() => window.shifts)).toEqual([]);
      });
    }
  }
}
