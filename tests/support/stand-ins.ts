import type { ActionHandler, ModuleRuntime } from '../../src/game/context.ts';
import type { ModuleSchema } from '../../src/compiler/module-schema.ts';
import { NO_REQUIREMENT, type Choice } from '../../src/story/types.ts';

/**
 * Stands in for a module's scene action in tests: offers one choice per scene
 * the action can lead to (its win, lose, flee, … targets), so play can go
 * down every route the real module could take. An action that leads nowhere
 * lets the scene go on.
 */
const outcomeChooser: ActionHandler = {
  when: 'afterText',
  run(state, data, context) {
    const outcomes = Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] in context.story.scenes);
    if (outcomes.length === 0) return { kind: 'continue', state };
    const choices = outcomes.map(([name, target]): Choice => ({ label: name, target, requires: NO_REQUIREMENT, effects: [], sfx: null, annotations: {} }));
    return { kind: 'present', state, blocks: state.run.blocks, choices };
  },
};

/** A stand-in runtime for every action a module schema declares. */
export function standIn(schema: ModuleSchema): ModuleRuntime {
  return { id: schema.id, actions: Object.fromEntries(Object.keys(schema.actions).map((type) => [type, outcomeChooser])) };
}
