import type { ActionHandler, ModuleRuntime } from '../../game/context.ts';
import { resetRun } from '../../game/flow.ts';
import { nextRandom } from '../../game/rng.ts';
import { applyEffect, meets } from '../../game/rules.ts';
import { NO_REQUIREMENT, type Choice } from '../../story/types.ts';
import {
  CORE_MODULE_ID,
  type GotoData,
  type GrantSkillData,
  type ResetData,
  type RollDiceData,
  type WakeSequenceData,
} from './schema.ts';

/** Label of the one choice a wake sequence offers. */
export const WAKE_UP_LABEL = 'Wake up';

/** What a wake sequence shows before the scene's own text. */
const WAKE_DOTS = '...';

const goto: ActionHandler = {
  when: 'afterText',
  run(state, raw) {
    const data = raw as GotoData;
    const allowed = meets(state.run, { flags: data.requires, items: data.require_items, skills: data.require_skills });
    return allowed ? { kind: 'goto', state, target: data.target } : { kind: 'continue', state };
  },
};

const rollDice: ActionHandler = {
  when: 'afterText',
  run(state, raw) {
    const data = raw as RollDiceData;
    const roll = nextRandom(state.run.rngSeed);
    const result = Math.floor(roll.value * data.dice) + 1;
    return {
      kind: 'goto',
      state: { ...state, run: { ...state.run, rngSeed: roll.seed } },
      target: result <= data.threshold ? data.success_target : data.failure_target,
    };
  },
};

const reset: ActionHandler = {
  when: 'enter',
  run(state, raw, context) {
    return { kind: 'continue', state: resetRun(state, (raw as ResetData).full, context) };
  },
};

/**
 * Waking up after an ending: dots, a pause, then the scene's text (its
 * flavour for how the last run ended), and one choice that leads on. The
 * remembered cause is used up.
 */
const wakeSequence: ActionHandler = {
  when: 'enter',
  run(state, raw, context) {
    const data = raw as WakeSequenceData;
    const [first, ...rest] = state.run.blocks;
    const pause = data.wait_duration > 0 ? `{w=${data.wait_duration / 1000}}` : '';
    const prefix = context.story.player?.wakePrefix;
    const opening = prefix !== undefined ? [WAKE_DOTS, (prefix + (first ?? '')).trimEnd()]
      : [first === undefined ? WAKE_DOTS : WAKE_DOTS + pause + '\n' + first];
    const annotations = { fadeDuration: data.fade_duration, advanceDelay: prefix === undefined ? undefined : data.wait_duration };
    const wake: Choice = { label: WAKE_UP_LABEL, target: data.target, requires: NO_REQUIREMENT, effects: [], sfx: null, annotations };
    return {
      kind: 'present',
      state: { ...state, run: { ...state.run, cause: null } },
      blocks: [...opening, ...rest],
      choices: [wake],
    };
  },
};

const grantSkill: ActionHandler = {
  when: 'afterText',
  run(state, raw) {
    const run = applyEffect(state.run, { kind: 'addSkill', skill: (raw as GrantSkillData).skill });
    return { kind: 'continue', state: { ...state, run } };
  },
};

export const coreRuntime: ModuleRuntime = {
  id: CORE_MODULE_ID,
  actions: {
    goto,
    roll_dice: rollDice,
    reset,
    wake_sequence: wakeSequence,
    grant_skill: grantSkill,
  },
};
