import { describe, expect, it } from 'vitest';
import { andiGame } from '../../games/andi.ts';
import { buildGame } from '../../src/compiler/node.ts';
import type { GameContext } from '../../src/game/context.ts';
import { newGame, reduce, type GameAction } from '../../src/game/reducer.ts';
import { nextRandom } from '../../src/game/rng.ts';
import { deserializeState, serializeState } from '../../src/game/save.ts';
import type { GameState } from '../../src/game/state.ts';
import { validateState } from '../../src/game/validate.ts';
import { THEMES } from '../../src/theme/themes.ts';
import { fakePage, testContext } from '../support/context.ts';
import { explore, replay } from '../support/explore.ts';
import { scene, storyOf } from '../support/game-fixture.ts';

/** A story that uses every core feature, small enough that random play visits all of it. */
const FIXTURE = storyOf(
  {
    start: scene(
      'id: start\nset_flags:\n  - a\nset_key_flags:\n  - k\nadd_items:\n  - Lamp\n  - name: Coin\n    type: consumable\n    count: 2',
      'One.\n\n---\n\nTwo {w=0.2} two.\n\n### Choices\n\n- Pay (uses: Coin) (sets: paid) (sfx: s.mp3) → shop\n- Roll → roll\n- Die (requires: a) → dead\n- Fight (requires: !paid) → fight\n- Learn → school\n- Hidden (requires: nothing) → start',
    ),
    shop: scene('id: shop\nclear_flags:\n  - a\nuse_items:\n  - Lamp\nrandom_texts:\n  - "A. ||| B."\n  - C.', '### Choices\n\n- Home (requires: paid) → start\n- Roll → roll'),
    roll: scene('id: roll\nactions:\n  - type: roll_dice\n    dice: d6\n    threshold: 3\n    success_target: start\n    failure_target: shop', 'Rolling.'),
    school: scene('id: school\nset_flags:\n  - nothing\nclear_flags:\n  - nothing\nactions:\n  - type: grant_skill\n    skill: Fly\n  - type: goto\n    target: dead\n    require_skills: Fly\n    require_items: "!Lamp"\n  - type: goto\n    target: start'),
    dead: scene('id: dead\ndeath_flag: fell\nending_title: Dead', 'You fell.'),
    fight: scene('id: fight\nactions:\n  - type: start_battle\n    enemy_id: rat\n    win_target: start\n    lose_target: dead', 'A rat.'),
    wake: scene('id: wake\nno_read_tracking: true\nrandom_flavor:\n  - Morning.\n  - text: Ouch.\n    requires: fell\nactions:\n  - type: reset\n  - type: wake_sequence\n    target: start'),
  },
  { extra: { 'assets/sfx/s.mp3': '' }, config: { restart: 'wake' }, choiceSlots: 6 },
);

/** Pages by text length: long texts take two pages, and a text with a wait has a hold. */
const fixtureContext = testContext(FIXTURE, {
  pagesOf: (source) => (source.includes('{w=') ? [fakePage(4, [2]), fakePage(3)] : source.length > 6 ? [fakePage(5), fakePage(2)] : [fakePage(source.length)]),
});

function randomAction(roll: number, pick: number): GameAction {
  const weighted: [number, GameAction][] = [
    [30, { type: 'advance' }],
    [20, { type: 'tick', dtMs: [0, 1, 16, 40, 160, 2000][Math.floor(pick * 6)] as number }],
    [25, { type: 'choose', index: Math.floor(pick * 8) - 1 }],
    [6, { type: 'back' }],
    [6, { type: 'playAgain' }],
    [2, { type: 'restart', full: pick < 0.3 }],
    [6, { type: 'set', settings: [{ skip: true }, { skip: false }, { auto: true }, { auto: false }, { speed: 'fast' as const }, { speed: 'normal' as const }][Math.floor(pick * 6)] as object }],
    [3, { type: 'relayout' }],
    [2, { type: 'module', module: pick < 0.5 ? 'battle' : 'nosuch', input: { anything: pick } }],
  ];
  let left = roll * weighted.reduce((sum, [weight]) => sum + weight, 0);
  for (const [weight, action] of weighted) {
    left -= weight;
    if (left < 0) return action;
  }
  return { type: 'advance' };
}

interface Walk {
  readonly scenes: Set<string>;
  readonly phases: Set<string>;
  readonly steps: number;
}

/**
 * Plays `steps` random actions from a state (a new game by default) and checks after each one that
 * the state is valid, is plain data, survives a save unchanged, and that the
 * reducer gave the same answer when asked twice.
 */
function walk(context: GameContext, seed: number, steps: number, roundTripEvery: number, from: GameState = newGame(context, seed)): Walk {
  const { story } = context;
  let random = seed;
  const draw = (): number => {
    const roll = nextRandom(random);
    random = roll.seed;
    return roll.value;
  };
  let state = from;
  const scenes = new Set<string>();
  const phases = new Set<string>();
  for (let step = 0; step < steps; step++) {
    const action = randomAction(draw(), draw());
    const next = reduce(state, action, context);
    const where = `seed ${seed} step ${step} action ${JSON.stringify(action)}`;
    const problems = validateState(next, story);
    if (problems.length > 0) throw new Error(`${where}: invalid state: ${problems.join('; ')}`);
    if (step % roundTripEvery === 0) {
      const serialized = serializeState(next, story);
      expect(deserializeState(serialized, story), where).toEqual(next);
      expect(serializeState(deserializeState(serialized, story), story), where).toBe(serialized);
      expect(reduce(state, action, context), where).toEqual(next);
    }
    state = next;
    scenes.add(state.run.scene);
    phases.add(state.run.phase);
  }
  return { scenes, phases, steps };
}

describe('random action sequences', () => {
  it('never produce an invalid state, and every state survives a save exactly (fixture story)', () => {
    const scenes = new Set<string>();
    const phases = new Set<string>();
    for (let seed = 1; seed <= 150; seed++) {
      const result = walk(fixtureContext, seed, 300, 1);
      result.scenes.forEach((id) => scenes.add(id));
      result.phases.forEach((phase) => phases.add(phase));
    }
    // The school scene has no text and always routes on, so it is never the scene on screen.
    expect([...scenes].sort()).toEqual(Object.keys(FIXTURE.scenes).filter((id) => id !== 'school').sort());
    expect([...phases].sort()).toEqual(['choices', 'ending', 'module', 'text']);
  });

  it('never produce an invalid state, and every state survives a save exactly (Andi story)', () => {
    const build = buildGame(andiGame, THEMES, 'public');
    if (build.story === null) throw new Error('The Andi story does not compile');
    const context = testContext(build.story, { pagesOf: (source) => (source.length > 300 ? [fakePage(40), fakePage(20)] : [fakePage(Math.min(source.length, 30))]) });
    const scenes = new Set<string>();
    // Random play alone stays near the start, so walks also begin where each line of play stops.
    const { paths, reached } = explore(context, [1, 2, 3], { detail: 'full', playAgain: true });
    let seed = 0;
    for (const path of paths) {
      const state = replay(path, context);
      for (let repeat = 0; repeat < 4; repeat++) walk(context, ++seed, 600, 20, state).scenes.forEach((id) => scenes.add(id));
    }
    for (let repeat = 0; repeat < 20; repeat++) walk(context, ++seed, 600, 20).scenes.forEach((id) => scenes.add(id));
    expect(scenes.size).toBeGreaterThanOrEqual(Math.floor(reached.size / 2));
  });

  it('the same seed and the same actions give the same game', () => {
    const play = (): GameState => {
      let state = newGame(fixtureContext, 99);
      let random = 5;
      for (let step = 0; step < 500; step++) {
        const a = nextRandom(random);
        const b = nextRandom(a.seed);
        random = b.seed;
        state = reduce(state, randomAction(a.value, b.value), fixtureContext);
      }
      return state;
    };
    expect(play()).toEqual(play());
  });
});
