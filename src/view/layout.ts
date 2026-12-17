import type { Orientation, TextSlot } from '../stage/geometry.ts';
import { CAPTION_SLOT, CHOICE_SLOT, ENDING_TITLE_SLOT, STORY_SLOT } from '../story/slots.ts';

/** Number of choice buttons the game screen has. A scene can never offer more at once. */
export const CHOICE_SLOT_COUNT = 6;

/** The controls along the top edge, in order. */
export const HUD_BUTTONS = ['back', 'auto', 'skip', 'fast', 'save', 'load', 'theme'] as const;
export type HudButton = (typeof HUD_BUTTONS)[number];

export const NOTICE_SLOT = 'notice';
export const HUD_SLOT = 'hud';

/** Where everything on the game screen sits, in virtual pixels. Themes cannot change it. */
export interface GameLayout {
  readonly story: TextSlot;
  readonly log: TextSlot[];
  readonly controls: TextSlot[];
  /** Choice buttons from top to bottom; offered choices fill them from the first. */
  readonly choices: readonly TextSlot[];
  readonly endingTitle: TextSlot;
  /** One line over the background when the story box is hidden. */
  readonly caption: TextSlot;
  /** Message of a scene that waits for a module; takes the place of the story box. */
  readonly notice: TextSlot;
  readonly hud: Readonly<Record<HudButton, TextSlot>>;
  /** Default place of a sprite: centre x and bottom y. */
  readonly spriteAnchor: { readonly x: number; readonly y: number };
  /** Largest size a sprite is drawn at. */
  readonly spriteBox: { readonly width: number; readonly height: number };
}

function column(count: number, x: number, y: number, width: number, height: number, gap: number, lines: number): TextSlot[] {
  return Array.from({ length: count }, (_, i) => ({
    x,
    y: y + i * (height + gap),
    width,
    height,
    paddingX: 24,
    paddingY: 8,
    lines,
    align: 'center' as const,
  }));
}

function controls(x: number, y: number, width: number, height: number, gap: number): TextSlot[] {
  return [0, 1].flatMap(col => column(3, x + col * (width + gap), y, width, height, 20, 2));
}

function hudRow(x: number, y: number, width: number, gap: number, perRow: number): Record<HudButton, TextSlot> {
  const entries = HUD_BUTTONS.map((name, i): [HudButton, TextSlot] => [
    name,
    {
      x: x + (i % perRow) * (width + gap),
      y: y + Math.floor(i / perRow) * (56 + gap),
      width,
      height: 56,
      paddingX: 8,
      paddingY: 4,
      lines: 1,
      align: 'center',
    },
  ]);
  return Object.fromEntries(entries) as Record<HudButton, TextSlot>;
}

export const GAME_LAYOUT: Readonly<Record<Orientation, GameLayout>> = {
  landscape: {
    log: column(2, 160, 700, 1600, 152, 16, 3),
    controls: controls(160, 318, 470, 106, 660),
    story: { x: 160, y: 700, width: 1600, height: 320, paddingX: 32, paddingY: 32, lines: 4, align: 'start' },
    choices: column(CHOICE_SLOT_COUNT, 360, 236, 1200, 64, 12, 1),
    endingTitle: { x: 160, y: 96, width: 1600, height: 112, paddingX: 32, paddingY: 24, lines: 1, align: 'center' },
    caption: { x: 160, y: 900, width: 1600, height: 112, paddingX: 32, paddingY: 24, lines: 1, align: 'center' },
    notice: { x: 160, y: 700, width: 1600, height: 320, paddingX: 48, paddingY: 64, lines: 3, align: 'center' },
    hud: hudRow(160, 16, 220, 10, 7),
    spriteAnchor: { x: 960, y: 700 },
    spriteBox: { width: 640, height: 600 },
  },
  portrait: {
    log: column(2, 40, 1240, 1000, 280, 16, 5),
    controls: controls(40, 760, 490, 132, 20),
    story: { x: 40, y: 1240, width: 1000, height: 576, paddingX: 32, paddingY: 32, lines: 8, align: 'start' },
    choices: column(CHOICE_SLOT_COUNT, 40, 484, 1000, 112, 12, 2),
    endingTitle: { x: 40, y: 200, width: 1000, height: 208, paddingX: 32, paddingY: 24, lines: 2, align: 'center' },
    caption: { x: 40, y: 1500, width: 1000, height: 208, paddingX: 32, paddingY: 24, lines: 2, align: 'center' },
    notice: { x: 40, y: 1240, width: 1000, height: 576, paddingX: 48, paddingY: 96, lines: 6, align: 'center' },
    hud: hudRow(40, 16, 242, 10, 4),
    spriteAnchor: { x: 540, y: 1240 },
    spriteBox: { width: 800, height: 720 },
  },
};

/** The slots whose text the build checks for fit, by the name text fields use. */
export const CHECKED_SLOTS: Readonly<Record<string, (layout: GameLayout) => TextSlot>> = {
  log: layout => layout.log[0] as TextSlot,
  control: layout => layout.controls[0] as TextSlot,
  [STORY_SLOT]: (layout) => layout.story,
  [CHOICE_SLOT]: (layout) => layout.choices[0] as TextSlot,
  [ENDING_TITLE_SLOT]: (layout) => layout.endingTitle,
  [CAPTION_SLOT]: (layout) => layout.caption,
  [NOTICE_SLOT]: (layout) => layout.notice,
  [HUD_SLOT]: (layout) => layout.hud.back,
};
