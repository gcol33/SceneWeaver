import type { GameState } from '../../src/game/state.ts';
import { newGame, reduce } from '../../src/game/reducer.ts';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import type { Story } from '../../src/story/types.ts';
import { viewModel } from '../../src/view/view-model.ts';
import { testContext } from './context.ts';
import { readToEnd, type PlayPath } from './explore.ts';

export type Route = readonly [ending: string, seed: number, buttons: string];

export function replayRoutes(routes: readonly Route[]) {
  return function playthroughs(story: Story, onChoice?: (state: GameState) => void): PlayPath[] {
    const context = testContext(story, { modules: MODULE_RUNTIMES });
    return routes.map(([scene, seed, buttons]) => {
      const choices = [...buttons].map(Number);
      const scenes: string[] = [];
      const visit = (id: string) => scenes.push(id);
      let state = newGame(context, seed);
      visit(state.run.scene);
      state = readToEnd(state, context, visit);
      for (const index of choices) {
        onChoice?.(state);
        const choice = viewModel(state, context).choices[index];
        if (!choice) throw new Error('Missing button in ' + state.run.scene);
        state = reduce(state, choice.action, context);
        visit(state.run.scene);
        state = readToEnd(state, context, visit);
      }
      if (state.run.scene !== scene || state.run.phase !== 'ending') throw new Error(scene + ' stopped at ' + state.run.scene);
      return { seed, choices, scenes, stop: { scene, kind: 'ending', module: null } };
    });
  };
}
