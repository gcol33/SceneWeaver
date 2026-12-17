import type { GameState } from '../../src/game/state.ts';
import { newGame, reduce } from '../../src/game/reducer.ts';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import type { Story } from '../../src/story/types.ts';
import { viewModel } from '../../src/view/view-model.ts';
import { testContext } from './context.ts';
import { readToEnd, type PlayPath } from './explore.ts';

/** Seed and zero-based button presses. Repeated runs include Play again and memory inputs. */
const routes: [string, number, string][] = [
  ['GIS_ending', 1, '0000'],
  ['coffee_end_bad', 1, '001000011'],
  ['squirrel_police_ending', 1, '0010010111000'],
  ['ending_early_exit', 1, '00100000000010040000000'],
  ['ending_quiz_fail_moritz', 1, '00100100'],
  ['AGNES_defeat', 1, '00100020000101010101010101010100'],
  ['ANNA_defeat', 1, '0010000000000101010101010101010100'],
  ['MANU_defeat', 1, '001000200001104000101010101010100'],
  ['MICHI_defeat', 1, '00100000000010040000001000000100004040040001010100'],
  ['karl_defeat', 1, '001000000000100400000010000001000101010101010101010100'],
  ['johannes_defeat', 2, '001000000000100400000000010000001000101010101010101010100'],
  ['dnd_group_defeat', 1, '0010002000011040001104110400100010101010100'],
  ['STEFAN_defeat', 1, '001000200001104000110411040000101010100'],
  ['ending_quiz_fail_siegrun', 18, '0010002000011041100004110400000040040004004000000000001'],
  ['ending_bbq_nosmile', 2, '0010000000001004000000000000001001011100000000400000400110001000000200'],
  ['ending_bbq_noflora', 2, '0010000000001004000000000000001000100100000000400000400110000000000001000200001100010000002000'],
  ['ending_bbq_flora_noknowledge', 2, '0010000000001004000000000000001001011100000000400000400110001000000200000000001000200001100010000002000'],
  ['ending_bbq_flora_knowledge_nomagglass', 28, '0010000000001004000000000001001011100000000400000040011000100000020000000000100020000001104110411040004000000000001200000002000'],
  ['ending_bbq_charcoal_nolighter', 28, '001000000000100400000000000100101110000000040000004001100010000002000000000010002000000110411041104000400000000000120000000200000000000001000200002000000100000010000011011411040040000000000000000000010002000011000100000020000'],
  ['ending_bbq_nocharcoal', 31, '00100000000010040000000000001001011100000004000004001100010000002000000000010002000000110411041104000040004000000000000120000000200000000000001000200002000000100000010000030114110400000000000000000000010002000011000100000020000'],
  ['ending_bbq_charcoal_lighter_nobeer', 28, '001000000000100400000000000100101110000000040000004001100010000002000000000010002000000110411041104000400000000000120000000200000000000001000200002000000100000010000011011411040040000000000000000000010001001010011000100000020000'],
  ['credits', 28, '00100000000010040000000000010010111000000004000000400110001000000200000000001000200000011041104110400040000000000012000000020000000000000100020000200000010000001000001101141104004000000000000000000001000100101001000121201240000400400000001000000000'],
];

export function playthroughs(story: Story, onChoice?: (state: GameState) => void): PlayPath[] {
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
}
