import { andiGame } from '../../games/andi.ts';
import { buildGame } from '../../src/compiler/node.ts';
import { enterScene } from '../../src/game/flow.ts';
import { newGame, reduce } from '../../src/game/reducer.ts';
import type { GameState, RunState } from '../../src/game/state.ts';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import type { Story } from '../../src/story/types.ts';
import { viewModel } from '../../src/view/view-model.ts';
import { testContext } from './context.ts';
import { readToEnd } from './explore.ts';

export const story = buildGame(andiGame, [], 'public').story as Story;
export const context = testContext(story, { modules: MODULE_RUNTIMES });

export function visit(scene: string, seed = 1, patch: Partial<RunState> = {}) {
  const state = newGame(context, seed);
  return readToEnd(enterScene({ ...state, run: { ...state.run, ...patch } }, scene, context), context);
}

export function press(state: GameState, input: string) {
  const choice = viewModel(state, context).choices.find(c => c.action.type === 'module' && c.action.input === input);
  if (!choice) throw new Error('No button ' + input + ' at ' + state.run.scene);
  return reduce(state, choice.action, context);
}
