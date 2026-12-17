import { f, type InferFields } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

export const CORE_MODULE_ID = 'core';

const gotoFields = {
  target: f.scene('goto target'),
  requires: f.optional(f.terms('flag'), []),
  require_items: f.optional(f.terms('item'), []),
  require_skills: f.optional(f.terms('skill'), []),
};

const rollDiceFields = {
  dice: f.dice(),
  /** The roll succeeds when it is at most this number. */
  threshold: f.int({ min: 1 }),
  success_target: f.scene('roll success target'),
  failure_target: f.scene('roll failure target'),
  /** The roll decides the route without being shown. */
  hidden: f.optional(f.boolean(), false),
};

const resetFields = {
  /** Also clears key flags, key items, skills and read marks. */
  full: f.optional(f.boolean(), false),
};

const wakeSequenceFields = {
  target: f.scene('wake target'),
  /** Milliseconds the screen stays on "..." before the text continues. */
  wait_duration: f.optional(f.int({ min: 0 }), 1500),
  /** Milliseconds over which the target's background fades in. */
  fade_duration: f.optional(f.int({ min: 0 }), 4000),
};

const grantSkillFields = {
  skill: f.name('skill', 'write'),
};

export type GotoData = InferFields<typeof gotoFields>;
export type RollDiceData = InferFields<typeof rollDiceFields>;
export type ResetData = InferFields<typeof resetFields>;
export type WakeSequenceData = InferFields<typeof wakeSequenceFields>;
export type GrantSkillData = InferFields<typeof grantSkillFields>;

/** Scene actions every story can use: routing, dice, reset, waking up, skills. */
export const coreSchema: ModuleSchema = {
  id: CORE_MODULE_ID,
  actions: {
    goto: gotoFields,
    roll_dice: rollDiceFields,
    reset: resetFields,
    wake_sequence: wakeSequenceFields,
    grant_skill: grantSkillFields,
  },
  choiceAnnotations: {},
};
