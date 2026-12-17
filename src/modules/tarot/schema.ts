import { f, type InferFields } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

/** Tarot readings that hint at what the player has not found yet. */
export const tarotSchema = {
  id: 'tarot',
  actions: {
    draw_tarot: {
      target: f.scene('tarot target'),
      /** Where the reading leads when the player already has everything. */
      ready_target: f.scene('tarot ready target'),
    },
  },
  choiceAnnotations: {},
} satisfies ModuleSchema;

export type Tarot = InferFields<typeof tarotSchema.actions.draw_tarot>;
