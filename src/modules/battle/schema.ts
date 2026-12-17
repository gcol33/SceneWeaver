import { f, type InferFields } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

/** Turn-based battles: the scene actions and the battle menu annotation on choices. */
export const battleSchema = {
  id: 'battle',
  actions: {
    start_battle: {
      enemy_id: f.string(),
      terrain: f.optional(f.string(), 'none'),
      /** Factor applied to the enemy's hit points for this encounter. */
      enemy_hp_modifier: f.optional(f.number({ min: 0 }), 1),
      win_target: f.scene('battle win target'),
      lose_target: f.scene('battle lose target'),
      flee_target: f.optional(f.scene('battle flee target'), null),
    },
    heal_player: {
      /** Hit points restored; absent = full heal. */
      amount: f.optional(f.int({ min: 1 }), null),
    },
  },
  choiceAnnotations: {
    battle: f.enumOf(['attack', 'skill', 'defend', 'item', 'flee']),
  },
} satisfies ModuleSchema;

export type Encounter = InferFields<typeof battleSchema.actions.start_battle>;
