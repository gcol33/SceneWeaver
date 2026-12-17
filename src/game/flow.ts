import { sceneOf, type Scene } from '../story/types.ts';
import { REVEAL_START, completeReveal } from '../text/reveal.ts';
import type { ActionResult, GameContext } from './context.ts';
import { randomIndex } from './rng.ts';
import { applyEffects } from './rules.ts';
import { EMPTY_INVENTORY, readKey, type GameState, type RunState } from './state.ts';

/** Scene changes one input may cause through `goto` actions before the story is taken to loop forever. */
const HOP_LIMIT = 100;

function withRun(state: GameState, patch: Partial<RunState>): GameState {
  return { ...state, run: { ...state.run, ...patch } };
}

/** Whether skip mode rushes the block on screen. */
export function isSkipping(state: GameState): boolean {
  return state.settings.skip && state.run.blockWasRead;
}

/** Shows a page of the current block from its start, or fully revealed while skipping. */
export function showPage(state: GameState, page: number, context: GameContext): GameState {
  const pages = context.pages(state.run.blocks[state.run.block] as string);
  const timeline = (pages[page] ?? pages[0])?.timeline;
  const reveal = timeline !== undefined && isSkipping(state) ? completeReveal(timeline) : REVEAL_START;
  return withRun(state, { page, reveal, idleMs: 0 });
}

/** Shows a text block of the current visit and marks it as read. */
function showBlock(state: GameState, block: number, context: GameContext): GameState {
  const scene = sceneOf(context.story, state.run.scene);
  const key = readKey(scene.id, block);
  const tracked = scene.readTracking === 'normal';
  const shown = withRun(state, { phase: 'text', block, blockWasRead: tracked && state.read[key] === true });
  const marked = tracked && shown.read[key] !== true ? { ...shown, read: { ...shown.read, [key]: true as const } } : shown;
  return showPage(marked, 0, context);
}

/** The text of this visit: one of the scene's variants, then a flavour text if any applies. */
function pickBlocks(run: RunState, scene: Scene): { blocks: readonly string[]; seed: number } {
  let seed = run.rngSeed;
  let blocks = scene.variants[0] ?? [];
  if (scene.variants.length > 1) {
    const pick = randomIndex(seed, scene.variants.length);
    seed = pick.seed;
    blocks = scene.variants[pick.index] as readonly string[];
  }
  const matching = scene.flavors.filter((flavor) => flavor.cause !== null && flavor.cause === run.cause);
  const eligible = matching.length > 0 ? matching : scene.flavors.filter((flavor) => flavor.cause === null);
  if (eligible.length > 0) {
    const pick = randomIndex(seed, eligible.length);
    seed = pick.seed;
    blocks = [...blocks, (eligible[pick.index] as (typeof eligible)[number]).text];
  }
  return { blocks, seed };
}

/**
 * Runs the scene's actions from `run.nextAction` on. With `enterOnly`, stops
 * at the first action that waits for the text. Returns the state and whether
 * the scene was left or handed to a module, in which case the caller is done.
 */
function runActions(state: GameState, context: GameContext, hops: number, enterOnly: boolean): { state: GameState; settled: boolean } {
  let current = state;
  for (;;) {
    const scene = sceneOf(context.story, current.run.scene);
    const action = scene.actions[current.run.nextAction];
    if (action === undefined) return { state: current, settled: false };
    const handler = context.modules.handler(action.module, action.type);
    if (enterOnly && handler?.when !== 'enter') return { state: current, settled: false };
    if (handler === undefined) {
      return { state: withRun(current, { phase: 'module', pending: { module: action.module, type: action.type } }), settled: true };
    }
    const result: ActionResult = handler.run(withRun(current, { nextAction: current.run.nextAction + 1 }), action.data, context);
    if (result.kind === 'module') {
      const pending = { module: action.module, type: action.type };
      return { state: withRun(result.state, { phase: 'module', pending, idleMs: 0 }), settled: true };
    }
    if (result.kind === 'goto') return { state: enterSceneAfter(result.state, result.target, context, hops + 1), settled: true };
    current = result.kind === 'present' ? withRun(result.state, { blocks: result.blocks, presented: result.choices }) : result.state;
  }
}

function enterSceneAfter(state: GameState, sceneId: string, context: GameContext, hops: number): GameState {
  if (hops > HOP_LIMIT) throw new Error(`Scene "${sceneId}" was reached through more than ${HOP_LIMIT} goto actions in a row: the story loops`);
  const scene = sceneOf(context.story, sceneId);
  const affected = applyEffects(state.run, scene.effects);
  const { blocks, seed } = pickBlocks(affected, scene);
  const entered = withRun(state, {
    ...affected,
    scene: sceneId,
    cause: scene.cause ?? affected.cause,
    blocks,
    rngSeed: seed,
    presented: null,
    block: 0,
    page: 0,
    reveal: REVEAL_START,
    blockWasRead: false,
    idleMs: 0,
    nextAction: 0,
    pending: null,
    phase: 'text',
  });
  const atEnter = runActions(entered, context, hops, true);
  if (atEnter.settled) return atEnter.state;
  return atEnter.state.run.blocks.length > 0 ? showBlock(atEnter.state, 0, context) : finishText(atEnter.state, context, hops);
}

/** Enters a scene: its effects, its text for this visit, then its first block or what follows the text. */
export function enterScene(state: GameState, sceneId: string, context: GameContext): GameState {
  return enterSceneAfter(state, sceneId, context, 0);
}

/** The text of the scene is read: runs its remaining actions, then offers its choices or ends the story. */
function finishText(state: GameState, context: GameContext, hops: number): GameState {
  const blocksBefore = state.run.blocks;
  const ran = runActions(state, context, hops, false);
  if (ran.settled) return ran.state;
  if (ran.state.run.blocks !== blocksBefore && ran.state.run.blocks.length > 0) return showBlock(ran.state, 0, context);
  const scene = sceneOf(context.story, ran.state.run.scene);
  return withRun(ran.state, { phase: scene.ending !== null ? 'ending' : 'choices', idleMs: 0 });
}

/** Moves on from a fully revealed page: next page, next block, or what follows the text. */
export function continueText(state: GameState, context: GameContext): GameState {
  const { run } = state;
  const pages = context.pages(run.blocks[run.block] as string);
  if (run.page + 1 < pages.length) return showPage(state, run.page + 1, context);
  if (run.block + 1 < run.blocks.length) return showBlock(state, run.block + 1, context);
  return finishText(state, context, 0);
}

/**
 * Starts the run over. Soft: flags, consumables and the way back are gone;
 * key flags, key items and skills stay. Full: everything is gone, read marks
 * included. The scene on screen is not changed.
 */
export function resetRun(state: GameState, full: boolean, context: GameContext): GameState {
  const { run } = state;
  return {
    ...state,
    history: [],
    read: full ? {} : state.read,
    run: {
      ...run,
      flags: [],
      keyFlags: full ? [] : run.keyFlags,
      inventory: full ? EMPTY_INVENTORY : { ...run.inventory, consumables: {} },
      cause: full ? null : run.cause,
      modules: context.modules.initialSlices(full ? undefined : run.modules),
    },
  };
}

/** Activate newly installed modules for visits saved at an unavailable action. */
export function resumeVisit(state: GameState, context: GameContext): GameState {
  const { run } = state;
  const defaults = context.modules.initialSlices();
  if (Object.keys(defaults).every(id => id in run.modules)) return state;
  const initialized = withRun(state, { modules: { ...defaults, ...run.modules } });
  if (!run.pending || !context.modules.handler(run.pending.module, run.pending.type)) return initialized;
  const action = sceneOf(context.story, run.scene).actions[run.nextAction];
  if (action?.type !== run.pending.type || action.module !== run.pending.module) return initialized;
  return finishText(withRun(initialized, { pending: null }), context, 0);
}
