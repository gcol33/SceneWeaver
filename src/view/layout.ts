import { STAGE_SIZE, type Orientation, type TextSlot } from '../stage/geometry.ts';
import type { Artwork } from '../story/types.ts';
import { CAPTION_SLOT, CHOICE_SLOT_COUNT, CHOICE_SLOT, ENDING_TITLE_SLOT, STORY_SLOT } from '../story/slots.ts';

export const HUD_BUTTONS = ['back', 'auto', 'skip', 'fast', 'save', 'load', 'theme', 'menu'] as const;
export type HudButton = (typeof HUD_BUTTONS)[number];
export const NOTICE_SLOT = 'notice';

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
  const entries = HUD_BUTTONS.map((name, i): [HudButton, TextSlot] =>
    [name, p ? slot(44 + i * 124, 20, 124, 124) : slot(1358 + i * 64, 24, 64, 54)]);
  return Object.fromEntries(entries) as Record<HudButton, TextSlot>;
}

export function gameLayout(orientation: Orientation, style: BattleStyle, height = STAGE_SIZE[orientation].height) {
  const p = orientation === 'portrait';
  const anchored = (cell: TextSlot, fraction = 1): TextSlot => {
    if (!p) return cell;
    const offset = cell.y - STAGE_SIZE.portrait.height * fraction;
    return { ...cell, y: height * fraction + offset, anchor: { fraction, offset } };
  };
  const bottom = (cell: TextSlot) => anchored(cell);
  const middle = (cell: TextSlot) => anchored(cell, 0.5);
  const duel = style === 'pokemon';
  const expedition = style === 'exp33';
  const left = expedition ? 50 : 934;
  const logX = expedition ? 1040 : 50;
  const plate = (right: boolean) => p
    ? { ...slot(right ? 556 : 40, 160, 484, 138, 2, 20, 18), typeScale: 1.5 }
    : slot(right ? 1300 : 50, right && duel ? 566 : 110, 570, 106);
  const hero = plate(duel);
  const foe = plate(!duel);
  const story = p ? bottom(slot(40, 1508, 1000, 372, 5, 32, 26)) : slot(160, 808, 1600, 230, 3, 32, 25);
  const controls = p ? grid(slot(40, 1448, 490, 132, 2), CHOICE_SLOT_COUNT, 2, 510, 150)
    .map(cell => ({ ...bottom(cell), typeScale: 1.22 }))
    : grid(slot(left, 714, 459, 98, 2, 18), CHOICE_SLOT_COUNT, 2, 477, 114);
  const messages = (y: number, count = 2) => p ? grid(slot(40, y, 1000, 184, 4, 28, 8), count, 1, 0, 186)
    .map(cell => ({ ...bottom(cell), typeScale: 1.42 }))
    : grid(slot(logX, 714, 830, 162, 4), 2, 1, 0, 164);
  const log = messages(1056);
  const actions = (rows: number) => p ? grid(slot(40, 1898 - rows * 150, 1000, 132, 2), rows, 1, 0, 150)
    .map(cell => ({ ...bottom(cell), typeScale: 1.55 })) : controls;
  return {
    orientation, height,
    story: { ...story, align: 'start' as const },
    notice: story,
    choices: p ? grid(slot(40, 1368, 1000, 120, 2), CHOICE_SLOT_COUNT, 1, 0, -134).map(cell => ({ ...bottom(cell), typeScale: 1.5 }))
      : grid(slot(360, 718, 1200, 68), CHOICE_SLOT_COUNT, 1, 0, -82),
    controls, log,
    panels: {
      battle: { controls, log },
      quiz: { controls: actions(3), log: messages(1242, 1) },
      cards: { controls: actions(1), log: messages(1356) },
    },
    endingTitle: p ? { ...slot(40, 162, 1000, 150, 2), typeScale: 1.6 } : slot(160, 104, 1600, 92),
    caption: p ? bottom(slot(40, 1580, 1000, 208, 2)) : slot(160, 900, 1600, 112),
    hud: hud(p),
    hero, foe,
    round: p ? { ...slot(216, 314, 648, 98, 2), typeScale: 1.38 } : slot(650, 20, 620, 86, 2),
    taunt: p ? { ...bottom(slot(40, 878, 1000, 158, 3, 36)), typeScale: 1.4 } : slot(50, 284, 570, 192, 4, 36, 16),
    dice: grid(p ? slot(106, 312, 102, 102, 1, 4) : slot(86, 514, 134, 134, 1, 4), 2, 2, p ? 766 : 386, 0)
      .map(cell => ({ ...cell, typeScale: p ? 1.96 : 2.4 })),
    banner: { ...(p ? bottom(slot(40, 1204, 1000, 284, 2)) : slot(160, 306, 1600, 322, 2)), typeScale: p ? 2.45 : 3.8 },
    files: grid(slot(p ? 58 : 478, p ? 590 : 314, 308, p ? 158 : 94, 2, 12), 9, 3, 328, p ? 178 : 114).map(cell => ({ ...middle(cell), typeScale: p ? 1.5 : 1 })),
    modes: grid(slot(p ? 58 : 478, p ? 1220 : 736, 308, p ? 158 : 94, 2, 12), 3, 3, 328, 0).map(cell => ({ ...middle(cell), typeScale: p ? 1.5 : 1 })),
    spriteAnchor: p ? { x: 540, y: height / 2 + 240 } : { x: 960, y: 808 },
    spriteBox: p ? { width: 800, height: 720 } : { width: 760, height: 720 },
  };
}

export type GameLayout = ReturnType<typeof gameLayout>;

/** Place the eyes opposite the speech tail and leave space for hands and held objects. */
export function battleFrame({ orientation, height, round, taunt }: GameLayout, art?: Artwork) {
  const { fighter, focus = 0.5 } = art ?? {};
  const portrait = orientation === 'portrait';
  const start = portrait ? round.y + round.height : 0;
  const end = portrait ? taunt.y : height;
  const room = end - start;
  const stage = STAGE_SIZE[orientation];
  const tail = portrait ? 36 : 76;
  const clear = taunt.x + taunt.width + tail + 24;
  const eyes = portrait ? start + Math.max(246, room * 0.35) : taunt.y + taunt.height / 2;
  const eyeLine = fighter?.eyeLine ?? 0.2;
  const faceX = 1140;
  // Expand about the eyes until the top and sides reach the frame, within the pose's safe zoom.
  const span = Math.ceil(Math.max(faceX / focus, (stage.width - faceX) / (1 - focus), eyes / eyeLine));
  const width = portrait ? Math.max(stage.width, (fighter?.portrait ?? 1080) * Math.min(1, room / 820))
    : Math.min(span, fighter?.landscape ?? 1200);
  const left = portrait ? Math.min(0, Math.max(stage.width - width, stage.width / 2 - width * focus))
    : Math.max(clear - width * (fighter?.leftEdge ?? 0), faceX - width * focus);
  return { left, top: eyes - width * eyeLine, width, tail };
}

export const LAYOUTS = Object.fromEntries((Object.keys(BATTLE_STYLES) as BattleStyle[]).map(style =>
  [style, { landscape: gameLayout('landscape', style), portrait: gameLayout('portrait', style) }])) as Record<BattleStyle, Record<Orientation, GameLayout>>;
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
  [STORY_SLOT]: layout => layout.story,
  [CHOICE_SLOT]: layout => layout.choices[0] as TextSlot,
  [ENDING_TITLE_SLOT]: layout => layout.endingTitle,
  [CAPTION_SLOT]: layout => layout.caption,
  [NOTICE_SLOT]: layout => layout.notice,
};
