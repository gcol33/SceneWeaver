import { f, type InferFields } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

/** The recap of what the player gained in the run that just ended. */
export const memorySchema = {
  id: 'memory',
  actions: {
    memory_chain: {
      /** Scene entered when there is nothing to recap, and after the recap. */
      fallback: f.scene('memory fallback'),
    },
  },
  choiceAnnotations: {},
} satisfies ModuleSchema;

export type Memory = InferFields<typeof memorySchema.actions.memory_chain>;
