import { walk, randomAction } from '../support/walk.ts';
import { describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/game/reducer.ts';
import { nextRandom } from '../../src/game/rng.ts';
import type { GameState } from '../../src/game/state.ts';
import { fakePage, testContext } from '../support/context.ts';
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
