import type { Orientation, TextSlot } from '../stage/geometry.ts';

export interface DemoSlots {
  readonly log: TextSlot;
  readonly story: TextSlot;
  /** One button slot per theme, in theme order. */
  readonly themeButtons: readonly TextSlot[];
}

const THEME_BUTTON_COUNT = 6;

function buttonGrid(x: number, y: number, columns: number, width: number, gap: number): TextSlot[] {
  return Array.from({ length: THEME_BUTTON_COUNT }, (_, i) => ({
    x: x + (i % columns) * (width + gap),
    y: y + Math.floor(i / columns) * (64 + gap),
    width,
    height: 64,
    paddingX: 12,
    paddingY: 8,
    lines: 1,
    align: 'center',
  }));
}

/** Where the demo's text slots sit on the stage, per orientation. */
export const DEMO_SLOTS: Readonly<Record<Orientation, DemoSlots>> = {
  landscape: {
    log: { x: 160, y: 40, width: 1600, height: 128, paddingX: 32, paddingY: 16, lines: 2, align: 'start' },
    story: { x: 160, y: 700, width: 1600, height: 320, paddingX: 32, paddingY: 32, lines: 4, align: 'start' },
    themeButtons: buttonGrid(160, 604, 6, 240, 32),
  },
  portrait: {
    log: { x: 40, y: 40, width: 1000, height: 128, paddingX: 32, paddingY: 16, lines: 2, align: 'start' },
    story: { x: 40, y: 1240, width: 1000, height: 576, paddingX: 32, paddingY: 32, lines: 8, align: 'start' },
    themeButtons: buttonGrid(40, 1064, 3, 312, 32),
  },
};
