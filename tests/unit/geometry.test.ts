import { describe, expect, it } from 'vitest';
import { STAGE_SIZE, fitStage, slotTextBox, type Orientation, type TextSlot } from '../../src/stage/geometry.ts';
import { GAME_LAYOUT } from '../../src/view/layout.ts';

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
    const apart = (a: TextSlot, b: TextSlot): boolean =>
      a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    const together: TextSlot[][] = [
      [layout.story, layout.endingTitle, ...layout.choices, ...hud],
      [layout.notice, ...layout.choices, ...hud],
      [layout.caption, layout.endingTitle, ...layout.choices, ...hud],
    ];
    for (const group of together) {
      for (const a of group) for (const b of group) if (a !== b) expect(apart(a, b)).toBe(true);
    }
  });
});
