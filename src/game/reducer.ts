import { sceneOf } from '../story/types.ts';
import { completeReveal, isRevealComplete, releaseHold, tickReveal } from '../text/reveal.ts';
import type { GameContext } from './context.ts';
import { continueText, enterScene, isSkipping, resetRun, resumeVisit, showPage } from './flow.ts';
import { applyEffects, offeredChoices } from './rules.ts';
import {
  blankRun,
  DEFAULT_SETTINGS,
  HISTORY_LIMIT,
  STATE_VERSION,
  type GameState,
  type Settings,
  type TextSpeed,
} from './state.ts';

/** Everything that can happen to a game. */
export type GameAction =
  /** The player's one "go on" input: finish the reveal, or move to what comes next. */
  | { readonly type: 'advance' }
  /** Time passed. */
  | { readonly type: 'tick'; readonly dtMs: number }
  /** The player took the choice at this position among the offered ones. */
  | { readonly type: 'choose'; readonly index: number }
  /** Return to before the last choice. */
  | { readonly type: 'back' }
  /** From an ending: begin the next run. Key flags, key items and skills carry over. */
  | { readonly type: 'playAgain' }
  /** Start from the first scene. `full` also forgets what carries over and what was read. */
  | { readonly type: 'restart'; readonly full: boolean }
  | { readonly type: 'set'; readonly settings: Partial<Settings> }
  /** The pages of the text on screen changed (theme, orientation): show the block from its start. */
  | { readonly type: 'relayout' }
  /** An input for a module; the module's reducer interprets it. */
  | { readonly type: 'module'; readonly module: string; readonly input: unknown };

/** Pause after a page is revealed before auto mode continues. */
export const AUTO_ADVANCE_MS = 1500;
/** Pause between pages while skip mode rushes through read text. */
export const SKIP_ADVANCE_MS = 150;

const SPEED_FACTOR: Readonly<Record<TextSpeed, number>> = { normal: 1, fast: 1.8 };

/** A new game in its start scene. */
export function newGame(context: GameContext, seed: number, settings: Settings = DEFAULT_SETTINGS): GameState {
  const blank: GameState = {
    version: STATE_VERSION,
    run: blankRun(seed, context.modules.initialSlices()),
    history: [],
    read: {},
    settings,
    sound: null,
  };
  return enterScene(blank, context.story.start, context);
}

function currentTimeline(state: GameState, context: GameContext) {
  const page = context.pages(state.run.blocks[state.run.block] as string)[state.run.page];
  if (page === undefined) throw new Error(`Scene "${state.run.scene}" block ${state.run.block} has no page ${state.run.page}`);
  return page.timeline;
}

function advance(state: GameState, context: GameContext): GameState {
  if (state.run.phase !== 'text') return state;
  const { reveal } = state.run;
  const timeline = currentTimeline(state, context);
  if (reveal.held) return { ...state, run: { ...state.run, reveal: releaseHold(reveal) } };
  if (!isRevealComplete(timeline, reveal)) return { ...state, run: { ...state.run, reveal: completeReveal(timeline), idleMs: 0 } };
  return continueText(state, context);
}

function tick(state: GameState, dtMs: number, context: GameContext): GameState {
  if (!(dtMs > 0)) return state;
  if (context.story.player && state.run.phase === 'choices' && isSkipping(state)
    && offeredChoices(state.run, sceneOf(context.story, state.run.scene)).length === 1) {
    const idleMs = state.run.idleMs + dtMs;
    return idleMs >= SKIP_ADVANCE_MS ? choose(state, 0, context) : { ...state, run: { ...state.run, idleMs } };
  }
  if (state.run.pending) return context.modules.module(state.run.pending.module)?.tick?.(state, dtMs, context) ?? state;
  if (state.run.phase !== 'text') return state;
  const { run } = state;
  const timeline = currentTimeline(state, context);
  if (!isRevealComplete(timeline, run.reveal)) {
    if (isSkipping(state)) return { ...state, run: { ...run, reveal: completeReveal(timeline), idleMs: 0 } };
    const reveal = tickReveal(timeline, run.reveal, dtMs * SPEED_FACTOR[state.settings.speed]);
    return reveal === run.reveal ? state : { ...state, run: { ...run, reveal } };
  }
  const idleMs = run.idleMs + dtMs;
  const waited = { ...state, run: { ...run, idleMs } };
  const delay = run.presented?.[0]?.annotations.advanceDelay;
  if (run.block === 0 && typeof delay === 'number') return idleMs >= delay ? continueText(waited, context) : waited;
  if (isSkipping(state) && idleMs >= SKIP_ADVANCE_MS) return continueText(waited, context);
  if (state.settings.auto && idleMs >= AUTO_ADVANCE_MS) return continueText(waited, context);
  return waited;
}

function choose(state: GameState, index: number, context: GameContext): GameState {
  const { run } = state;
  if (run.phase !== 'choices') return state;
  const choice = offeredChoices(run, sceneOf(context.story, run.scene))[index];
  if (choice === undefined) return state;
  const history = [...state.history, run].slice(-HISTORY_LIMIT);
  const sound = choice.sfx === null ? state.sound : { serial: (state.sound?.serial ?? 0) + 1, file: choice.sfx };
  const chosen: GameState = { ...state, history, sound, run: applyEffects(run, choice.effects) };
  return enterScene(chosen, choice.target, context);
}

function back(state: GameState, context: GameContext): GameState {
  const previous = state.history.at(-1);
  if (previous === undefined) return state;
  return resumeVisit({ ...state, run: previous, history: state.history.slice(0, -1) }, context);
}

function playAgain(state: GameState, context: GameContext): GameState {
  const scene = sceneOf(context.story, state.run.scene);
  if (state.run.phase !== 'ending' || scene.ending?.restart !== true) return state;
  return enterScene({ ...state, history: [] }, context.story.restart, context);
}

function relayout(state: GameState, context: GameContext): GameState {
  return state.run.phase === 'text' ? showPage(state, 0, context) : state;
}

/**
 * The state machine: the next state for a state and an action. Pure; the
 * same inputs always give the same output, and no input is modified.
 */
export function reduce(state: GameState, action: GameAction, context: GameContext): GameState {
  switch (action.type) {
    case 'advance':
      return advance(state, context);
    case 'tick':
      return tick(state, action.dtMs, context);
    case 'choose':
      return choose(state, action.index, context);
    case 'back':
      return back(state, context);
    case 'playAgain':
      return playAgain(state, context);
    case 'restart':
      return enterScene(resetRun(state, action.full, context), context.story.start, context);
    case 'set':
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case 'relayout':
      return relayout(resumeVisit(state, context), context);
    case 'module': {
      const module = context.modules.module(action.module);
      return module?.reduce === undefined ? state : module.reduce(state, action.input, context);
    }
  }
}
