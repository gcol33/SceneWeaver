import { f } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

/** The recap of what the player gained in the run that just ended. */
export const memorySchema: ModuleSchema = {
  id: 'memory',
  actions: {
    memory_chain: {
      /** Scene entered when there is nothing to recap, and after the recap. */
      fallback: f.scene('memory fallback'),
    },
  },
  choiceAnnotations: {},
};
