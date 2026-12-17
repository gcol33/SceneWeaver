import { expect, test } from '@playwright/test';
import { MODULE_SCENES } from '../support/andi.ts';
import { openGame } from './game.ts';

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test('module controls keep their slots in ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openGame(page);
    const errors = await page.evaluate(scenes => {
      const { game, stage, clock } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
      clock.pause();
      const base = game.state;
      const problems: string[] = [];
      const boxes = () => JSON.stringify([...stage.element.querySelectorAll('.sw-slot')].map(e => e.getBoundingClientRect()));
      const fixed = boxes();
      for (const id of scenes) {
        game.load(base);
        game.load(game.sceneState(id));
        while (game.state.run.phase === 'text') game.dispatch({ type: 'advance' });
        if (game.state.run.scene !== id || !game.model.screen) {
          if (id !== 'memory_start' && id !== 'dnd_group_dancing') problems.push(id + ' not interactive');
          continue;
        }
        const check = () => {
          if (boxes() !== fixed) problems.push(id + ' moved');
          for (const slot of stage.element.querySelectorAll('[data-shown="true"]')) {
            const box = slot.querySelector('.sw-slot-text')?.getBoundingClientRect();
            if (!box) throw new Error(id);
            for (const glyph of slot.querySelectorAll('.sw-glyph')) {
              const r = glyph.getBoundingClientRect();
              if (r.left < box.left - 0.05 || r.right > box.right + 0.05 ||
                  r.top < box.top - 0.05 || r.bottom > box.bottom + 0.05) problems.push(id + ' overflow');
            }
          }
        };
        check();
        const control = stage.element.querySelector<HTMLElement>('[data-slot="control-0"]');
        if (control?.dataset.shown !== 'true') throw new Error(id + ' missing button');
        control.focus();
        control.click();
        check();
      }
      return problems;
    }, Object.values(MODULE_SCENES).flat());
    expect(errors).toEqual([]);
  });
}
