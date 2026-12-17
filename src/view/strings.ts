import type { StoryText } from '../compiler/compile.ts';
import { WAKE_UP_LABEL } from '../modules/core/runtime.ts';
import { CHOICE_SLOT } from '../story/slots.ts';
import type { Theme } from '../theme/theme.ts';
import { BATTLE_STYLES, HUD_SLOT, NOTICE_SLOT, type HudButton } from './layout.ts';

export function titleLines(title: string): string {
  return title.replace(': ', '\n');
}

export const PLAY_AGAIN_LABEL = 'Play again';

/** Button of the notice shown where the story waits for a module. */
export const START_OVER_LABEL = 'Start over';

export const HUD_LABELS: Readonly<Record<Exclude<HudButton, 'theme'>, string>> = {
  menu: 'Menu',
  back: 'Back',
  auto: 'Auto',
  skip: 'Skip',
  fast: 'Fast',
  save: 'Save',
  load: 'Load',
};

/** Message of a scene whose action belongs to a module that is not part of this build. */
export function moduleNotice(moduleId: string): string {
  return `This scene continues in the ${moduleId} module, which is not available yet.`;
}

/** Shown when a save cannot be used; the reason goes to the console. */
export const LOAD_FAILED_NOTICE = 'This save cannot be loaded.';

/** Every text the engine itself puts on screen, so the build checks them like story text. */
export function engineTexts(moduleIds: readonly string[], themes: readonly Theme[], title: string): StoryText[] {
  const file = '(engine)';
  const ui = (text: string, slot: string, what: string): StoryText => ({ text, role: 'ui', slot, paged: false, what, line: 0, scene: null, file });
  return [
    ui(titleLines(title), 'banner', 'title'),
    ...Array.from({ length: 20 }, (_, i) => ui(String(i + 1), 'die', 'd20')),
    ui(PLAY_AGAIN_LABEL, CHOICE_SLOT, 'play again button'),
    ui(START_OVER_LABEL, CHOICE_SLOT, 'start over button'),
    ui(WAKE_UP_LABEL, CHOICE_SLOT, 'wake up button'),
    ...Object.entries(HUD_LABELS).map(([name, label]) => ui(label, HUD_SLOT, `${name} button`)),
    ...themes.map((theme) => ui(theme.name, 'theme', `theme button "${theme.id}"`)),
    ...[...Object.values(BATTLE_STYLES), 'Slot 3', 'Empty', 'Saved', 'Load', 'Save', 'Close'].map(label => ui(label, 'file', 'menu')),
    ui(LOAD_FAILED_NOTICE, NOTICE_SLOT, 'load failed notice'),
    ...moduleIds.map((id) => ui(moduleNotice(id), NOTICE_SLOT, `notice for module "${id}"`)),
  ];
}
