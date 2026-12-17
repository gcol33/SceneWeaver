import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import type { Story } from '../../src/story/types.ts';

/**
 * The Andi scenes whose scene action belongs to a module that is not built
 * yet, by module. Play that reaches one of them shows the module notice.
 */
export const SCENES_WAITING_FOR_MODULES: Readonly<Record<string, readonly string[]>> = {
  battle: [
    'AGNES_battle',
    'AGNES_battle_coffee',
    'ANNA_battle',
    'ANNA_battle_coffee',
    'MANU_battle',
    'MICHI_battle',
    'MICHI_battle_coffee',
    'STEFAN_battle',
    'STEFAN_battle_coffee',
    'dnd_group_battle',
    'dnd_group_battle_coffee',
    'dnd_group_dancing',
    'johannes_battle',
    'karl_battle',
  ],
  memory: ['memory_start'],
  quiz: ['quiz_excursion', 'quiz_excursion2'],
  tarot: ['FRANZ_before_elevator0', 'FRANZ_before_elevator1', 'FRANZ_tarot'],
};

/** The scenes of a story by whether all their actions belong to modules this build has. */
export function andiSceneClasses(story: Story): { waiting: Set<string>; coreOnly: Set<string> } {
  const have = new Set(MODULE_RUNTIMES.map((module) => module.id));
  const waiting = new Set<string>();
  const coreOnly = new Set<string>();
  for (const scene of Object.values(story.scenes)) {
    (scene.actions.some((action) => !have.has(action.module)) ? waiting : coreOnly).add(scene.id);
  }
  return { waiting, coreOnly };
}
