import type { GameContext } from '../../src/game/context.ts';
import { newGame, reduce, type GameAction } from '../../src/game/reducer.ts';
import { offeredChoices } from '../../src/game/rules.ts';
import type { GameState } from '../../src/game/state.ts';
import { sceneOf } from '../../src/story/types.ts';

/** Where a line of play stops: an ending, a scene that waits for a module, or a scene with nothing on offer. */
export interface Stop {
  readonly scene: string;
  readonly kind: 'ending' | 'module' | 'dead-end';
  /** Module the scene waits for, when `kind` is `module`. */
  readonly module: string | null;
}

/**
 * A way to play from a new game: the seed and the button taken at each scene
 * that offers any. At an ending that can be played again, button 0 is "play
 * again", as on the game screen.
 */
export interface PlayPath {
  readonly seed: number;
  readonly choices: readonly number[];
  /** Scenes on screen along the path, in order; a scene that routes on without text is never on screen. */
  readonly scenes: readonly string[];
  readonly stop: Stop;
}

export interface Exploration {
  /** One shortest path to every stop that play can reach. */
  readonly paths: readonly PlayPath[];
  /** Every scene some line of play shows or stops in. */
  readonly reached: ReadonlySet<string>;
  readonly states: number;
}

/** Reads the text on screen to its end. `onScene` is told every scene that comes on screen on the way. */
export function readToEnd(state: GameState, context: GameContext, onScene: (scene: string) => void = () => undefined): GameState {
  let current = state;
  for (let step = 0; current.run.phase === 'text'; step++) {
    if (step > 100_000) throw new Error(`Text of scene "${current.run.scene}" does not end`);
    const next = reduce(current, { type: 'advance' }, context);
    if (next.run.scene !== current.run.scene) onScene(next.run.scene);
    current = next;
  }
  return current;
}

/** Plays a path from a new game to its stop. */
export function replay(path: PlayPath, context: GameContext): GameState {
  let state = readToEnd(newGame(context, path.seed), context);
  for (const index of path.choices) {
    const action: GameAction = state.run.phase === 'ending' ? { type: 'playAgain' } : { type: 'choose', index };
    state = readToEnd(reduce(state, action, context), context);
  }
  if (state.run.scene !== path.stop.scene) throw new Error(`Path to "${path.stop.scene}" ends in "${state.run.scene}"`);
  return state;
}

/**
 * What decides how play can continue from a state, apart from chance; states
 * that agree on it are explored once. The random seed is left out because it
 * never repeats, which would make the search endless; the dice fall
 * differently along the many routes and for each start seed.
 */
function situation(state: GameState, detail: Detail): string {
  const { scene, phase, flags, keyFlags, inventory, cause, presented } = state.run;
  const targets = presented?.map((choice) => choice.target);
  if (detail === 'full') return JSON.stringify([scene, phase, flags, keyFlags, inventory, cause, targets]);
  return JSON.stringify([scene, phase, keyFlags, inventory.keyItems, inventory.skills, targets]);
}

/**
 * How finely situations are told apart. `full` finds every route, which is
 * only feasible within one run. `carried` tells situations apart by scene and
 * by what carries over between runs, so it stays small across any number of
 * runs; it finds real routes but not necessarily all.
 */
export type Detail = 'full' | 'carried';

export interface ExploreOptions {
  readonly detail: Detail;
  /** Go on with "play again" after endings. */
  readonly playAgain: boolean;
}

/**
 * Plays a story breadth-first from a new game for each seed, taking every
 * offered choice in every situation, and returns the shortest path found to
 * each place where play stops.
 */
export function explore(context: GameContext, seeds: readonly number[], options: ExploreOptions, stateLimit = 500_000): Exploration {
  const seen = new Set<string>();
  const reached = new Set<string>();
  const stops = new Map<string, PlayPath>();
  interface Node {
    readonly state: GameState;
    readonly seed: number;
    readonly choices: readonly number[];
    readonly scenes: readonly string[];
  }
  let frontier: Node[] = seeds.map((seed) => {
    const first = newGame(context, seed);
    const scenes = [first.run.scene];
    const state = readToEnd(first, context, (scene) => scenes.push(scene));
    return { state, seed, choices: [], scenes };
  });

  while (frontier.length > 0) {
    const next: Node[] = [];
    for (const node of frontier) {
      const { run } = node.state;
      const key = situation(node.state, options.detail);
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > stateLimit) throw new Error(`More than ${stateLimit} situations; the story is too large to explore exhaustively`);
      reached.add(run.scene);
      const scene = sceneOf(context.story, run.scene);
      const offered = run.phase === 'choices' ? offeredChoices(run, scene) : [];
      if (offered.length === 0) {
        const kind = run.phase === 'ending' ? 'ending' : run.phase === 'module' ? 'module' : 'dead-end';
        const stopKey = `${kind}:${run.scene}`;
        if (!stops.has(stopKey)) {
          stops.set(stopKey, { seed: node.seed, choices: node.choices, scenes: node.scenes, stop: { scene: run.scene, kind, module: run.pending?.module ?? null } });
        }
      }
      const follow = (action: GameAction, index: number): void => {
        const entered = reduce(node.state, action, context);
        const scenes = [...node.scenes, entered.run.scene];
        const state = readToEnd(entered, context, (scene) => scenes.push(scene));
        next.push({ state, seed: node.seed, choices: [...node.choices, index], scenes });
      };
      offered.forEach((_, index) => follow({ type: 'choose', index }, index));
      if (options.playAgain && run.phase === 'ending' && scene.ending?.restart === true) follow({ type: 'playAgain' }, 0);
    }
    frontier = next;
  }
  return { paths: [...stops.values()], reached, states: seen.size };
}
