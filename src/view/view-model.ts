import type { GameContext, ModuleScreen } from '../game/context.ts';
import type { GameAction } from '../game/reducer.ts';
import { offeredChoices } from '../game/rules.ts';
import type { GameState, Settings } from '../game/state.ts';
import { choiceLabel, sceneOf, type Sprite } from '../story/types.ts';
import { isRevealComplete, type Page } from '../text/index.ts';
import { moduleNotice, PLAY_AGAIN_LABEL, START_OVER_LABEL } from './strings.ts';

export interface ChoiceButton {
  readonly label: string;
  /** What pressing the button does. */
  readonly action: GameAction;
}

/** Everything the game screen shows for a state. Derived, never stored. */
export interface ViewModel {
  readonly background: string | null;
  readonly fadeDuration?: number;
  readonly sprites: readonly Sprite[];
  readonly music: string | null;
  /**
   * The story page on screen: the page being read, or the last page read
   * while the scene's choices or its ending are shown. Null when the visit
   * has no text or a module notice takes the place of the text.
   */
  readonly page: Page | null;
  /** Identifies the page on screen; changes exactly when another page must be drawn. */
  readonly pageKey: string;
  readonly revealCount: number;
  /** The page is still appearing or held. */
  readonly revealing: boolean;
  /** The text waits for the player to go on, so the cursor is shown. */
  readonly awaitsAdvance: boolean;
  readonly storyBoxVisible: boolean;
  readonly choices: readonly ChoiceButton[];
  readonly endingTitle: string | null;
  readonly caption: string | null;
  readonly screen: ModuleScreen | null;
  readonly notice: string | null;
  readonly canGoBack: boolean;
  readonly settings: Settings;
}

export function viewModel(state: GameState, context: GameContext): ViewModel {
  const { run } = state;
  const scene = sceneOf(context.story, run.scene);
  const inText = run.phase === 'text';
  const source = run.phase === 'module' ? undefined : run.blocks[run.block];
  const page = source === undefined ? null : (context.pages(source)[run.page] ?? null);
  const endingShown = run.phase === 'ending' && scene.ending?.restart === true;

  const screen = run.pending ? context.modules.module(run.pending.module)?.screen?.(state, context) ?? null : null;
  let choices: ChoiceButton[] = [];
  if (run.phase === 'choices') {
    choices = offeredChoices(run, scene).map((choice, index) => ({ label: choiceLabel(choice.label, choice.effects), action: { type: 'choose', index } }));
  } else if (endingShown) {
    choices = [{ label: PLAY_AGAIN_LABEL, action: { type: 'playAgain' } }];
  } else if (screen && run.pending) {
    const { module } = run.pending;
    choices = screen.buttons.map(({ label, input }) => ({ label, action: { type: 'module', module, input } }));
  } else if (run.phase === 'module') {
    // The story cannot go on from here, so the one way forward is a new run.
    choices = [{ label: START_OVER_LABEL, action: { type: 'restart', full: false } }];
  }

  const destination = run.presented?.[0];
  const fade = destination?.annotations.fadeDuration;
  const target = destination && typeof fade === 'number' ? context.story.scenes[destination.target] : undefined;
  return {
    fadeDuration: typeof fade === 'number' ? fade : undefined,
    background: screen?.background ?? target?.background ?? scene.background,
    sprites: scene.sprites,
    music: screen?.music ?? scene.music ?? context.story.defaultMusic,
    page,
    pageKey: source === undefined ? '' : `${run.scene}|${run.block}|${run.page}|${source}`,
    revealCount: inText ? run.reveal.count : (page?.glyphCount ?? 0),
    revealing: inText && page !== null && (run.reveal.held || !isRevealComplete(page.timeline, run.reveal)),
    awaitsAdvance: inText,
    storyBoxVisible: !scene.hideTextBox && page !== null,
    choices,
    endingTitle: endingShown ? (scene.ending?.title ?? context.story.defaultEndingTitle) : null,
    caption: scene.caption,
    screen,
    notice: screen || run.pending === null ? null : moduleNotice(run.pending.module),
    canGoBack: state.history.length > 0,
    settings: state.settings,
  };
}
