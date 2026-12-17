import type { Orientation, TextSlot } from '../stage/geometry.ts';
import { CAPTION_SLOT, CHOICE_SLOT_COUNT, CHOICE_SLOT, ENDING_TITLE_SLOT, STORY_SLOT } from '../story/slots.ts';

export const HUD_BUTTONS = ['back', 'auto', 'skip', 'fast', 'save', 'load', 'theme', 'menu'] as const;
export type HudButton = (typeof HUD_BUTTONS)[number];
export const NOTICE_SLOT = 'notice';
export const HUD_SLOT = 'hud';
export const BATTLE_STYLES = { dnd: 'Tabletop', pokemon: 'Pokémon', exp33: 'Expedition 33' };
export type BattleStyle = keyof typeof BATTLE_STYLES;

function slot(x: number, y: number, width: number, height: number, lines = 1, paddingX = 24, paddingY = 10): TextSlot {
  return { x, y, width, height, lines, paddingX, paddingY, align: 'center' };
}

function grid(cell: TextSlot, count: number, columns: number, dx: number, dy: number) {
  return Array.from({ length: count }, (_, i) => ({
    ...cell, x: cell.x + (i % columns) * dx, y: cell.y + Math.floor(i / columns) * dy,
  }));
}

function hud(p: boolean) {
  let x = 1868;
  const entries = HUD_BUTTONS.map((name, i): [HudButton, TextSlot] => {
    const width = name === 'theme' ? 270 : 136;
    x -= width;
    return [name, p ? slot(42 + (i % 4) * 250, 12 + Math.floor(i / 4) * 112, 246, 108, name === 'theme' ? 2 : 1, 8, 4)
      : slot(x, 24, width, 54, 1, 8, 4)];
  });
  return Object.fromEntries(entries) as Record<HudButton, TextSlot>;
}

function layout(p: boolean, style: BattleStyle) {
  const duel = style === 'pokemon';
  const expedition = style === 'exp33';
  const left = expedition ? 50 : 934;
  const logX = expedition ? 1040 : 50;
  const hero = p ? slot(40, duel ? 626 : 258, 484, 140, 2) : slot(duel ? 1300 : 50, duel ? 566 : 110, 570, 106);
  const foe = p ? slot(556, 258, 484, 140, 2) : slot(duel ? 50 : 1300, 110, 570, 106);
  const story = p ? slot(40, 1380, 1000, 500, 7, 32, 26) : slot(160, 808, 1600, 230, 3, 32, 25);
  return {
    story: { ...story, align: 'start' as const },
    notice: story,
    choices: p ? grid(slot(40, 1240, 1000, 120, 2), CHOICE_SLOT_COUNT, 1, 0, -134)
      : grid(slot(360, 718, 1200, 68), CHOICE_SLOT_COUNT, 1, 0, -82),
    controls: p ? grid(slot(40, 1444, 490, 132, 2), CHOICE_SLOT_COUNT, 2, 510, 150)
      : grid(slot(left, 714, 459, 98, 2, 18), CHOICE_SLOT_COUNT, 2, 477, 114),
    log: p ? grid(slot(40, 978, 1000, 220, 4), 2, 1, 0, 222)
      : grid(slot(logX, 714, 830, 162, 4), 2, 1, 0, 164),
    endingTitle: p ? slot(40, 266, 1000, 170, 2) : slot(160, 104, 1600, 92),
    caption: p ? slot(40, 1500, 1000, 208, 2) : slot(160, 900, 1600, 112),
    hud: hud(p),
    hero, foe,
    round: p ? slot(216, 412, 648, 100, 2) : slot(650, 110, 620, 86, 2),
    taunt: p ? slot(40, 800, 1000, 156, 3) : slot(duel ? 230 : 510, 552, 900, 126, 3),
    dice: grid(p ? slot(72, 524, 134, 134, 1, 4) : slot(86, 330, 134, 134, 1, 4), 2, 2, p ? 802 : 1614, 0)
      .map(cell => ({ ...cell, typeScale: 2.4 })),
    banner: { ...(p ? slot(40, 916, 1000, 284, 2) : slot(160, 306, 1600, 322, 2)), typeScale: p ? 2.45 : 3.8 },
    files: grid(slot(p ? 58 : 478, p ? 590 : 314, 308, p ? 158 : 94, 2, 12), 9, 3, 328, p ? 178 : 114),
    modes: grid(slot(p ? 58 : 478, p ? 1220 : 736, 308, p ? 158 : 94, 2, 12), 3, 3, 328, 0),
    spriteAnchor: p ? { x: 540, y: 1200 } : { x: 960, y: 808 },
    spriteBox: p ? { width: 800, height: 720 } : { width: 760, height: 720 },
  };
}

export type GameLayout = ReturnType<typeof layout>;
export const LAYOUTS = Object.fromEntries((Object.keys(BATTLE_STYLES) as BattleStyle[]).map(style =>
  [style, { landscape: layout(false, style), portrait: layout(true, style) }])) as Record<BattleStyle, Record<Orientation, GameLayout>>;
export const GAME_LAYOUT = LAYOUTS.dnd;

export const CHECKED_SLOTS: Readonly<Record<string, (layout: GameLayout) => TextSlot>> = {
  banner: layout => layout.banner,
  die: layout => layout.dice[0] as TextSlot,
  log: layout => layout.log[0] as TextSlot,
  control: layout => layout.controls[0] as TextSlot,
  taunt: layout => layout.taunt,
  hero: layout => layout.hero,
  foe: layout => layout.foe,
  round: layout => layout.round,
  file: layout => layout.files[0] as TextSlot,
  theme: layout => layout.hud.theme,
  [STORY_SLOT]: layout => layout.story,
  [CHOICE_SLOT]: layout => layout.choices[0] as TextSlot,
  [ENDING_TITLE_SLOT]: layout => layout.endingTitle,
  [CAPTION_SLOT]: layout => layout.caption,
  [NOTICE_SLOT]: layout => layout.notice,
  [HUD_SLOT]: layout => layout.hud.back,
};
