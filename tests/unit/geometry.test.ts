import { describe, expect, it } from 'vitest';
import { STAGE_SIZE, fitStage, slotTextBox, type Orientation, type TextSlot } from '../../src/stage/geometry.ts';
import { battleFrame, GAME_LAYOUT, gameLayout, LAYOUTS } from '../../src/view/layout.ts';
import { story } from '../support/modules.ts';

function expectSeparate(groups: TextSlot[][]) {
  for (const group of groups) {
    for (const [i, a] of group.entries()) for (const b of group.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
        JSON.stringify({ a, b })).toBe(true);
    }
  }
}

describe('fitStage', () => {
  it('fills a 16:9 window exactly', () => {
    expect(fitStage({ width: 1920, height: 1080 })).toEqual({ orientation: 'landscape', scale: 1, offsetX: 0, offsetY: 0 });
    expect(fitStage({ width: 1280, height: 720 }).scale).toBeCloseTo(2 / 3);
  });

  it('letterboxes a window of another shape and centres the stage', () => {
    const fit = fitStage({ width: 844, height: 390 });
    expect(fit.orientation).toBe('landscape');
    expect(fit.scale).toBeCloseTo(390 / 1080);
    expect(fit.offsetX).toBeCloseTo((844 - 1920 * (390 / 1080)) / 2);
    expect(fit.offsetY).toBe(0);
  });

  it('uses the portrait stage when the window is taller than wide', () => {
    const fit = fitStage({ width: 390, height: 844 });
    expect(fit.orientation).toBe('portrait');
    expect(fit.scale).toBeCloseTo(390 / 1080);
    expect(fit.offsetX).toBe(0);
    expect(fit.offsetY).toBe(0);
  });
});

describe('slotTextBox', () => {
  it('takes the padding off and divides the height into lines', () => {
    const slot: TextSlot = { x: 0, y: 0, width: 1600, height: 320, paddingX: 32, paddingY: 32, lines: 4, align: 'start' };
    expect(slotTextBox(slot)).toEqual({ width: 1536, lineHeight: 64, maxLines: 4, align: 'start' });
  });
});

describe('game screen slots', () => {
  it.each(['landscape', 'portrait'] as Orientation[])('lie inside the %s stage, and those shown together do not overlap', (orientation) => {
    const stage = STAGE_SIZE[orientation];
    const layout = GAME_LAYOUT[orientation];
    const hud = Object.values(layout.hud);
    const all = [layout.story, layout.endingTitle, layout.caption, layout.notice, ...layout.choices, ...hud];
    for (const slot of all) {
      expect(slot.x).toBeGreaterThanOrEqual(0);
      expect(slot.y).toBeGreaterThanOrEqual(0);
      expect(slot.x + slot.width).toBeLessThanOrEqual(stage.width);
      expect(slot.y + slot.height).toBeLessThanOrEqual(stage.height);
    }
    expectSeparate([
      [layout.story, layout.endingTitle, ...layout.choices, ...hud],
      [layout.notice, ...layout.choices, ...hud],
      [layout.caption, layout.endingTitle, ...layout.choices, ...hud],
    ]);
  });

  it.each([1920, 844 * 1080 / 390, 2400])('reserves the extra height for art at %d virtual pixels', height => {
    const layout = gameLayout('portrait', 'dnd', height);
    const { story, banner, panels, hud, endingTitle, round, taunt, controls } = layout;
    expect(hud.menu.y).toBe(20);
    expect(height - story.y - story.height).toBeCloseTo(40);
    expect(banner.y + banner.height).toBeCloseTo(story.y - 20);
    expect(slotTextBox(story)).toEqual(slotTextBox(GAME_LAYOUT.portrait.story));
    expect(taunt.y - round.y - round.height).toBeCloseTo(466 + height - 1920);
    for (const panel of Object.values(panels)) {
      const last = panel.controls.at(-1) as TextSlot;
      expect(height - last.y - last.height).toBeCloseTo(40);
      expectSeparate([[endingTitle, ...panel.log, ...panel.controls]]);
    }
    expectSeparate([[...Object.values(hud), layout.foe, layout.hero, round, ...layout.dice, taunt, ...layout.log, ...controls],
      [hud.menu, ...layout.files, ...layout.modes], [story, banner]]);
  });

  it.each(Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[])('keeps %s speech clear of every fighter and aims it at eye level', style => {
    const layout = LAYOUTS[style].landscape;
    const { taunt, hud, hero, foe, round, log, controls, dice } = layout;
    expectSeparate([[...Object.values(hud), hero, foe, round, ...dice, taunt, ...log, ...controls]]);
    const fighters = Object.values(story.artwork ?? {}).filter(art => art.fighter);
    expect(fighters.length).toBeGreaterThan(0);
    for (const art of fighters) {
      if (!art.fighter) continue;
      const { left, top, tail, width } = battleFrame(layout, art);
      expect(left + width * art.fighter.leftEdge).toBeGreaterThan(taunt.x + taunt.width + tail);
      expect(top + width * art.fighter.eyeLine).toBeCloseTo(taunt.y + taunt.height / 2);
      expect(left + width * art.focus).toBeLessThan(STAGE_SIZE.landscape.width);
    }
  });
});
