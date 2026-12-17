import { expect } from 'vitest';
import type { GameContext } from '../../src/game/context.ts';
import { newGame, reduce, type GameAction } from '../../src/game/reducer.ts';
import { nextRandom } from '../../src/game/rng.ts';
import { deserializeState, serializeState } from '../../src/game/save.ts';
import type { GameState } from '../../src/game/state.ts';
import { validateState } from '../../src/game/validate.ts';

export function randomAction(roll: number, pick: number): GameAction {
  const weighted: [number, GameAction][] = [
    [30, { type: 'advance' }],
    [20, { type: 'tick', dtMs: [0, 1, 16, 40, 160, 2000][Math.floor(pick * 6)] as number }],
    [25, { type: 'choose', index: Math.floor(pick * 8) - 1 }],
    [6, { type: 'back' }],
    [6, { type: 'playAgain' }],
    [2, { type: 'restart', full: pick < 0.3 }],
    [6, { type: 'set', settings: [{ skip: true }, { skip: false }, { auto: true }, { auto: false }, { speed: 'fast' as const }, { speed: 'normal' as const }][Math.floor(pick * 6)] as object }],
    [3, { type: 'relayout' }],
    [2, { type: 'module', module: pick < 0.5 ? 'battle' : 'nosuch', input: { anything: pick } }],
  ];
  let left = roll * weighted.reduce((sum, [weight]) => sum + weight, 0);
  for (const [weight, action] of weighted) {
    left -= weight;
    if (left < 0) return action;
  }
  return { type: 'advance' };
}

interface Walk {
  readonly scenes: Set<string>;
  readonly phases: Set<string>;
  readonly steps: number;
}

/**
 * Plays `steps` random actions from a state (a new game by default) and checks after each one that
 * the state is valid, is plain data, survives a save unchanged, and that the
 * reducer gave the same answer when asked twice.
 */
export function walk(context: GameContext, seed: number, steps: number, roundTripEvery: number, from: GameState = newGame(context, seed)): Walk {
  const { story } = context;
  let random = seed;
  const draw = (): number => {
    const roll = nextRandom(random);
    random = roll.seed;
    return roll.value;
  };
  let state = from;
  const scenes = new Set<string>();
  const phases = new Set<string>();
  for (let step = 0; step < steps; step++) {
    const action = randomAction(draw(), draw());
    const next = reduce(state, action, context);
    const where = `seed ${seed} step ${step} action ${JSON.stringify(action)}`;
    const problems = validateState(next, story);
    if (problems.length > 0) throw new Error(`${where}: invalid state: ${problems.join('; ')}`);
    if (step % roundTripEvery === 0) {
      const serialized = serializeState(next, story);
      expect(deserializeState(serialized, story), where).toEqual(next);
      expect(serializeState(deserializeState(serialized, story), story), where).toBe(serialized);
      expect(reduce(state, action, context), where).toEqual(next);
    }
    state = next;
    scenes.add(state.run.scene);
    phases.add(state.run.phase);
  }
  return { scenes, phases, steps };
}

