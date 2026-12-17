import { describe, expect, it } from 'vitest';
import { f } from '../../src/compiler/fields.ts';
import type { ModuleRuntime } from '../../src/game/context.ts';
import { AUTO_ADVANCE_MS, newGame, reduce, SKIP_ADVANCE_MS, type GameAction } from '../../src/game/reducer.ts';
import { HISTORY_LIMIT, type GameState } from '../../src/game/state.ts';
import { validateState } from '../../src/game/validate.ts';
import { coreRuntime, WAKE_UP_LABEL } from '../../src/modules/core/runtime.ts';
import { coreSchema } from '../../src/modules/core/schema.ts';
import type { Story } from '../../src/story/types.ts';
import { fakePage, testContext } from '../support/context.ts';
import { readToEnd } from '../support/explore.ts';
import { scene, storyOf } from '../support/game-fixture.ts';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const entry of Object.values(value)) deepFreeze(entry);
  }
  return value;
}

/** A game whose every state is frozen, so a reducer that modified its input would throw. */
function play(story: Story, options: Parameters<typeof testContext>[1] = {}, seed = 1) {
  const context = testContext(story, options);
  let state = deepFreeze(newGame(context, seed));
  const check = (): void => expect(validateState(state, story)).toEqual([]);
  check();
  return {
    context,
    get state() {
      return state;
    },
    get run() {
      return state.run;
    },
    do(...actions: GameAction[]) {
      for (const action of actions) {
        state = deepFreeze(reduce(state, action, context));
        check();
      }
      return state;
    },
    /** Reads the text on screen to its end. */
    read() {
      state = deepFreeze(readToEnd(state, context));
      check();
      return state;
    },
    choose(index: number) {
      return this.do({ type: 'choose', index });
    },
  };
}

const ADVANCE: GameAction = { type: 'advance' };
const tick = (dtMs: number): GameAction => ({ type: 'tick', dtMs });

const TWO_BLOCKS = storyOf({
  start: scene('id: start', 'First.\n\n---\n\nSecond.\n\n### Choices\n\n- Again → start\n- On → end'),
  end: scene('id: end', 'Done.'),
});

describe('newGame', () => {
  it('starts in the start scene on the first page of its first block, nothing revealed', () => {
    const game = play(TWO_BLOCKS);
    expect(game.run).toMatchObject({ scene: 'start', blocks: ['First.', 'Second.'], block: 0, page: 0, phase: 'text', reveal: { count: 0, held: false } });
    expect(game.state).toMatchObject({ version: 1, history: [], read: { 'start:0': true }, sound: null });
  });

  it('applies the effects of the start scene', () => {
    const story = storyOf({ start: scene('id: start\nset_flags:\n  - a\nadd_items:\n  - Lamp', 'Hi.\n\n### Choices\n\n- Go (requires: a) (require_items: Lamp) → start') });
    const game = play(story);
    expect(game.run.flags).toEqual(['a']);
    expect(game.run.inventory.keyItems).toEqual(['Lamp']);
  });
});

describe('tick', () => {
  it('reveals glyphs as time passes and never more than the page has', () => {
    const game = play(TWO_BLOCKS);
    game.do(tick(25));
    expect(game.run.reveal.count).toBe(2);
    game.do(tick(1000));
    expect(game.run.reveal.count).toBe(6);
    expect(game.run.phase).toBe('text');
  });

  it('reveals faster at fast speed', () => {
    const game = play(TWO_BLOCKS);
    game.do({ type: 'set', settings: { speed: 'fast' } }, tick(25));
    expect(game.run.reveal.count).toBe(4);
  });

  it('counts idle time once the page is revealed and does not move on by itself', () => {
    const game = play(TWO_BLOCKS);
    game.do(tick(100), tick(5000));
    expect(game.run).toMatchObject({ block: 0, idleMs: 5000 });
  });

  it('ignores time that is zero, negative or not a number, and time outside text', () => {
    const game = play(TWO_BLOCKS);
    const before = game.state;
    expect(game.do(tick(0), tick(-5), tick(Number.NaN))).toBe(before);
    game.read();
    const atChoices = game.state;
    expect(game.do(tick(100))).toBe(atChoices);
  });

  it('stops at a hold until the player goes on', () => {
    const story = storyOf({ start: scene('id: start', 'abcdef') });
    const game = play(story, { pagesOf: () => [fakePage(6, [3])] });
    game.do(tick(1000));
    expect(game.run.reveal).toMatchObject({ count: 3, held: true });
    game.do(tick(1000));
    expect(game.run.reveal.count).toBe(3);
    game.do(ADVANCE);
    expect(game.run.reveal.held).toBe(false);
    game.do(tick(1000));
    expect(game.run.reveal.count).toBe(6);
  });
});

describe('advance', () => {
  it('first completes the reveal, then moves to the next block, then to the choices', () => {
    const game = play(TWO_BLOCKS);
    game.do(tick(10), ADVANCE);
    expect(game.run).toMatchObject({ block: 0, reveal: { count: 6 } });
    game.do(ADVANCE);
    expect(game.run).toMatchObject({ block: 1, reveal: { count: 0 }, phase: 'text' });
    game.do(ADVANCE, ADVANCE);
    expect(game.run.phase).toBe('choices');
  });

  it('goes through every page of a block before the next block', () => {
    const story = storyOf({ start: scene('id: start', 'Long.\n\n---\n\nShort.') });
    const game = play(story, { pagesOf: (source) => (source === 'Long.' ? [fakePage(3), fakePage(2), fakePage(1)] : [fakePage(2)]) });
    const seen: string[] = [];
    while (game.run.phase === 'text') {
      seen.push(`${game.run.block}/${game.run.page}`);
      game.do(ADVANCE, ADVANCE);
    }
    expect(seen).toEqual(['0/0', '0/1', '0/2', '1/0']);
  });

  it('does nothing at choices and at an ending', () => {
    const game = play(TWO_BLOCKS);
    game.read();
    const atChoices = game.state;
    expect(game.do(ADVANCE)).toBe(atChoices);
    game.choose(1);
    game.read();
    expect(game.run.phase).toBe('ending');
    const atEnding = game.state;
    expect(game.do(ADVANCE)).toBe(atEnding);
  });

  it('a scene without text goes straight to its choices', () => {
    const story = storyOf({ start: scene('id: start', '### Choices\n\n- Go → start') });
    expect(play(story).run).toMatchObject({ phase: 'choices', blocks: [] });
  });
});

describe('choose', () => {
  const story = storyOf(
    {
      start: scene('id: start\nadd_items:\n  - name: Coin\n    type: consumable', 'Hi.\n\n### Choices\n\n- Hidden (requires: nope) → start\n- Pay (uses: Coin) (sets: paid) (sfx: click.mp3) → shop\n- Wait → start'),
      shop: scene('id: shop\nset_flags:\n  - nope', 'Shop.\n\n### Choices\n\n- Back (requires: paid) → start'),
    },
    { extra: { 'assets/sfx/click.mp3': '' } },
  );

  it('indexes the offered choices, applies the choice effects, then enters the target', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    expect(game.run).toMatchObject({ scene: 'shop', phase: 'text', flags: ['nope', 'paid'], inventory: { consumables: {} } });
    expect(game.state.sound).toEqual({ serial: 1, file: 'assets/sfx/click.mp3' });
    expect(game.state.history).toHaveLength(1);
  });

  it('gives each sound a new serial', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    game.read();
    game.choose(0);
    game.read();
    expect(game.run.inventory.consumables).toEqual({ Coin: 1 });
    game.choose(1);
    expect(game.state.sound).toEqual({ serial: 2, file: 'assets/sfx/click.mp3' });
  });

  it('ignores an index nothing is offered at, and any choice while text is showing', () => {
    const game = play(story);
    const inText = game.state;
    expect(game.choose(0)).toBe(inText);
    game.read();
    const atChoices = game.state;
    expect(game.choose(2)).toBe(atChoices);
    expect(game.choose(-1)).toBe(atChoices);
    expect(game.choose(0.5)).toBe(atChoices);
  });

  it('keeps at most the history limit of runs', () => {
    const game = play(TWO_BLOCKS);
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      game.read();
      game.choose(0);
    }
    expect(game.state.history).toHaveLength(HISTORY_LIMIT);
  });
});

describe('back', () => {
  it('returns to the choices before the last choice, with everything the run had then', () => {
    const story = storyOf({
      start: scene('id: start', 'Hi.\n\n### Choices\n\n- Go (sets: went) → next'),
      next: scene('id: next\nset_flags:\n  - there\nadd_items:\n  - Lamp', 'Next.\n\n### Choices\n\n- Home (requires: went, there) → start'),
    });
    const game = play(story);
    game.read();
    const before = game.run;
    game.choose(0);
    game.read();
    game.do({ type: 'back' });
    expect(game.run).toBe(before);
    expect(game.state.history).toEqual([]);
  });

  it('keeps what has been read and the settings', () => {
    const game = play(TWO_BLOCKS);
    game.do({ type: 'set', settings: { auto: true } });
    game.read();
    game.choose(1);
    game.do({ type: 'back' });
    expect(game.state.read).toEqual({ 'start:0': true, 'start:1': true, 'end:0': true });
    expect(game.state.settings.auto).toBe(true);
  });

  it('does nothing without history', () => {
    const game = play(TWO_BLOCKS);
    const before = game.state;
    expect(game.do({ type: 'back' })).toBe(before);
  });
});

describe('skip and auto', () => {
  it('auto mode moves on after its pause once the page is revealed, through blocks to the choices', () => {
    const game = play(TWO_BLOCKS);
    game.do({ type: 'set', settings: { auto: true } }, tick(1000));
    game.do(tick(AUTO_ADVANCE_MS - 1));
    expect(game.run.block).toBe(0);
    game.do(tick(1));
    expect(game.run).toMatchObject({ block: 1, reveal: { count: 0 }, idleMs: 0 });
    game.do(tick(1000), tick(AUTO_ADVANCE_MS));
    expect(game.run.phase).toBe('choices');
  });

  it('skip mode leaves unread text alone', () => {
    const game = play(TWO_BLOCKS);
    game.do({ type: 'set', settings: { skip: true } }, tick(20));
    expect(game.run.reveal.count).toBe(2);
    game.do(tick(10_000));
    expect(game.run).toMatchObject({ block: 0, phase: 'text' });
  });

  it('skip mode shows read text fully revealed and moves on after its short pause', () => {
    const game = play(TWO_BLOCKS);
    game.read();
    game.choose(0);
    game.do({ type: 'set', settings: { skip: true } });
    expect(game.run).toMatchObject({ scene: 'start', block: 0, blockWasRead: true });
    game.do(tick(1));
    expect(game.run.reveal.count).toBe(6);
    game.do(tick(SKIP_ADVANCE_MS));
    expect(game.run).toMatchObject({ block: 1, reveal: { count: 7 } });
    game.do(tick(SKIP_ADVANCE_MS));
    expect(game.run.phase).toBe('choices');
  });

  it('skip mode stops at the first block that was not read', () => {
    const story = storyOf({
      start: scene('id: start', 'Read.\n\n### Choices\n\n- A → fresh\n- B → start'),
      fresh: scene('id: fresh', 'New.\n\n### Choices\n\n- Back → start'),
    });
    const game = play(story);
    game.read();
    game.choose(1);
    game.do({ type: 'set', settings: { skip: true } }, tick(1), tick(SKIP_ADVANCE_MS));
    expect(game.run.phase).toBe('choices');
    game.choose(0);
    game.do(tick(20));
    expect(game.run).toMatchObject({ scene: 'fresh', phase: 'text', blockWasRead: false, reveal: { count: 2 } });
    game.do(tick(100 * SKIP_ADVANCE_MS));
    expect(game.run.phase).toBe('text');
  });

  it('a scene without read tracking is never skipped and leaves no read mark', () => {
    const story = storyOf({ start: scene('id: start\nno_read_tracking: true', 'Always.\n\n### Choices\n\n- Again → start') });
    const game = play(story);
    game.read();
    game.choose(0);
    expect(game.state.read).toEqual({});
    expect(game.run.blockWasRead).toBe(false);
  });
});

describe('set and relayout', () => {
  it('set changes only the given settings', () => {
    const game = play(TWO_BLOCKS);
    const run = game.run;
    game.do({ type: 'set', settings: { skip: true } }, { type: 'set', settings: { speed: 'fast' } });
    expect(game.state.settings).toEqual({ speed: 'fast', auto: false, skip: true });
    expect(game.run).toBe(run);
  });

  it('relayout shows the current block from its first page again', () => {
    const story = storyOf({ start: scene('id: start', 'Long.') });
    const game = play(story, { pagesOf: () => [fakePage(3), fakePage(2)] });
    game.do(ADVANCE, ADVANCE, tick(10));
    expect(game.run).toMatchObject({ page: 1, reveal: { count: 1 } });
    game.do({ type: 'relayout' });
    expect(game.run).toMatchObject({ block: 0, page: 0, reveal: { count: 0 }, phase: 'text' });
  });

  it('relayout changes nothing outside text', () => {
    const game = play(TWO_BLOCKS);
    game.read();
    const before = game.state;
    expect(game.do({ type: 'relayout' })).toBe(before);
  });
});

describe('endings, play again and restart', () => {
  const story = storyOf(
    {
      start: scene('id: start\nset_flags:\n  - f\nset_key_flags:\n  - k\nadd_items:\n  - Lamp\n  - name: Coin\n    type: consumable', 'Hi.\n\n### Choices\n\n- Die (requires: f, k) → dead\n- Stop → final'),
      dead: scene('id: dead\ndeath_flag: fell', 'You fell.'),
      final: scene('id: final\nno_restart: true', 'Over.'),
      wake: scene('id: wake\nrandom_flavor:\n  - Morning.\n  - text: Your bones hurt.\n    requires: fell\nactions:\n  - type: reset\n  - type: wake_sequence\n    target: start\n    wait_duration: 2000'),
    },
    { config: { restart: 'wake' } },
  );

  it('a scene without choices and actions is an ending', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    game.read();
    expect(game.run).toMatchObject({ scene: 'dead', phase: 'ending', cause: 'fell' });
  });

  it('play again enters the restart scene; its reset keeps key flags, key items and skills only', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    game.read();
    game.do({ type: 'playAgain' });
    expect(game.run).toMatchObject({ scene: 'wake', phase: 'text', flags: [], keyFlags: ['k'], inventory: { keyItems: ['Lamp'], consumables: {} } });
    expect(game.state.history).toEqual([]);
    expect(Object.keys(game.state.read)).toContain('dead:0');
  });

  it('the wake sequence shows dots, a pause and the flavour for how the run ended, then one choice', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    game.read();
    game.do({ type: 'playAgain' });
    expect(game.run.blocks).toEqual(['...{w=2}\nYour bones hurt.']);
    expect(game.run.cause).toBeNull();
    game.read();
    expect(game.run.phase).toBe('choices');
    expect(game.run.presented?.map((choice) => choice.label)).toEqual([WAKE_UP_LABEL]);
    game.choose(0);
    expect(game.run).toMatchObject({ scene: 'start', flags: ['f'], keyFlags: ['k'] });
  });

  it('play again does nothing outside an ending, and at an ending that forbids it', () => {
    const game = play(story);
    const inText = game.state;
    expect(game.do({ type: 'playAgain' })).toBe(inText);
    game.read();
    game.choose(1);
    game.read();
    expect(game.run).toMatchObject({ scene: 'final', phase: 'ending' });
    const atFinal = game.state;
    expect(game.do({ type: 'playAgain' })).toBe(atFinal);
  });

  it('restart begins at the start scene and keeps what carries over', () => {
    const game = play(story);
    game.read();
    game.choose(0);
    game.do({ type: 'restart', full: false });
    expect(game.run).toMatchObject({ scene: 'start', block: 0, flags: ['f'], keyFlags: ['k'], cause: 'fell' });
    expect(game.state.history).toEqual([]);
    expect(game.state.read).toMatchObject({ 'dead:0': true });
    expect(game.run.blockWasRead).toBe(true);
  });

  it('a full restart forgets everything but the settings', () => {
    const game = play(story);
    game.do({ type: 'set', settings: { speed: 'fast' } });
    game.read();
    game.choose(0);
    game.do({ type: 'restart', full: true });
    expect(game.run).toMatchObject({ scene: 'start', flags: ['f'], keyFlags: ['k'], cause: null, blockWasRead: false });
    expect(game.run.inventory).toEqual({ keyItems: ['Lamp'], consumables: { Coin: 1 }, skills: [] });
    expect(game.state.read).toEqual({ 'start:0': true });
    expect(game.state.settings.speed).toBe('fast');
  });
});

describe('core actions', () => {
  it('goto takes the first action whose requirements hold, after the text', () => {
    const story = storyOf({
      start: scene('id: start\nset_flags:\n  - b\nactions:\n  - type: goto\n    target: a\n    requires: a\n  - type: goto\n    target: b\n    requires: b\n  - type: goto\n    target: c', 'Hi.'),
      a: scene('id: a\nset_flags:\n  - a', 'A.'),
      b: scene('id: b', 'B.'),
      c: scene('id: c', 'C.'),
    });
    const game = play(story);
    expect(game.run).toMatchObject({ scene: 'start', phase: 'text' });
    game.do(ADVANCE, ADVANCE);
    expect(game.run.scene).toBe('b');
  });

  it('goto checks items and skills too', () => {
    const story = storyOf({
      start: scene('id: start\nadd_items:\n  - Lamp\nactions:\n  - type: goto\n    target: a\n    require_items: Lamp\n    require_skills: Fly\n  - type: goto\n    target: b\n    require_items: Lamp, !Rope'),
      a: scene('id: a\nadd_items:\n  - Rope\nactions:\n  - type: grant_skill\n    skill: Fly', 'A.'),
      b: scene('id: b', 'B.'),
    });
    expect(play(story).run.scene).toBe('b');
  });

  it('when no goto applies the scene offers its choices', () => {
    const story = storyOf({ start: scene('id: start\nclear_flags:\n  - never\nactions:\n  - type: goto\n    target: start\n    requires: never', 'Hi.\n\n### Choices\n\n- Stay (sets: never) → start') });
    const game = play(story);
    game.read();
    expect(game.run).toMatchObject({ scene: 'start', phase: 'choices', nextAction: 1 });
  });

  it('grant_skill gives the skill once the text is read', () => {
    const story = storyOf({ start: scene('id: start\nactions:\n  - type: grant_skill\n    skill: Fly', 'Learn.\n\n### Choices\n\n- Fly (require_skills: Fly) → start') });
    const game = play(story);
    expect(game.run.inventory.skills).toEqual([]);
    game.read();
    expect(game.run.inventory.skills).toEqual(['Fly']);
    expect(game.run.phase).toBe('choices');
  });

  it('roll_dice goes to the success target when the roll is at most the threshold', () => {
    const roll = (threshold: number): Story =>
      storyOf({
        start: scene(`id: start\nactions:\n  - type: roll_dice\n    dice: d6\n    threshold: ${threshold}\n    success_target: win\n    failure_target: lose`, 'Roll.'),
        win: scene('id: win', 'Win.'),
        lose: scene('id: lose', 'Lose.'),
      });
    const outcomes = (story: Story): string[] => Array.from({ length: 200 }, (_, seed) => play(story, {}, seed).read().run.scene);
    expect(new Set(outcomes(roll(6)))).toEqual(new Set(['win']));
    const half = outcomes(roll(3));
    const wins = half.filter((outcome) => outcome === 'win').length;
    expect(wins).toBeGreaterThan(60);
    expect(wins).toBeLessThan(140);
  });

  it('the same seed gives the same rolls; the seed moves on with each roll', () => {
    const story = storyOf({
      start: scene('id: start\nactions:\n  - type: roll_dice\n    dice: d2\n    threshold: 1\n    success_target: start2\n    failure_target: start2', 'Roll.'),
      start2: scene('id: start2', 'x.\n\n### Choices\n\n- Again → start'),
    });
    const a = play(story, {}, 42);
    const b = play(story, {}, 42);
    a.read();
    b.read();
    expect(a.state).toEqual(b.state);
    expect(a.run.rngSeed).not.toBe(42);
  });

  it('random texts pick one variant per visit', () => {
    const story = storyOf({ start: scene('id: start\nrandom_texts:\n  - One.\n  - Two.\n  - Three.', '### Choices\n\n- Again → start') });
    const picked = new Set(Array.from({ length: 60 }, (_, seed) => play(story, {}, seed).run.blocks.join()));
    expect(picked).toEqual(new Set(['One.', 'Two.', 'Three.']));
  });

  it('a flavour text is added after the text: one for the remembered cause, otherwise one without cause', () => {
    const scenes = {
      start: scene('id: start', 'Hi.\n\n### Choices\n\n- Fall → fall\n- Go → mood'),
      fall: scene('id: fall\ndeath_flag: fell', '### Choices\n\n- Go → mood'),
      mood: scene('id: mood\nrandom_flavor:\n  - Plain.\n  - text: Ouch.\n    requires: fell\n  - text: Brr.\n    requires: froze', 'Mood.'),
      cold: scene('id: cold\ndeath_flag: froze', '### Choices\n\n- Go → start'),
    };
    const story = storyOf(scenes, { config: { restart: 'cold' } });
    const viaFall = play(story);
    viaFall.read();
    viaFall.choose(0);
    viaFall.choose(0);
    expect(viaFall.run.blocks).toEqual(['Mood.', 'Ouch.']);
    const direct = play(story);
    direct.read();
    direct.choose(1);
    expect(direct.run.blocks).toEqual(['Mood.', 'Plain.']);
  });

  it('a story whose gotos loop is reported instead of hanging', () => {
    const story = storyOf({ start: scene('id: start\nactions:\n  - type: goto\n    target: start') });
    expect(() => newGame(testContext(story), 1)).toThrow(/the story loops/);
  });
});

describe('modules', () => {
  const counterSchema = { id: 'counter', actions: { count_up: { by: f.int({ min: 1 }), then: f.scene('count target') }, show_count: {} }, choiceAnnotations: {} };
  const story = storyOf(
    {
      start: scene('id: start\nactions:\n  - type: count_up\n    by: 2\n    then: start2', 'Count.'),
      start2: scene('id: start2\nactions:\n  - type: show_count', 'Shown.\n\n### Choices\n\n- Again → start'),
    },
    { modules: [coreSchema, counterSchema] },
  );
  const slice = (state: GameState): number => (state.run.modules.counter as { n: number }).n;
  const withCount = (state: GameState, n: number): GameState => ({ ...state, run: { ...state.run, modules: { ...state.run.modules, counter: { n } } } });
  const counter: ModuleRuntime = {
    id: 'counter',
    initialSlice: () => ({ n: 0 }),
    actions: {
      count_up: {
        when: 'afterText',
        run: (state, data) => ({ kind: 'goto', state: withCount(state, slice(state) + (data.by as number)), target: data.then as string }),
      },
      show_count: {
        when: 'enter',
        run: (state) => ({ kind: 'present', state, blocks: [`Count is ${slice(state)}.`], choices: [] }),
      },
    },
    reduce: (state, input) => withCount(state, input as number),
  };

  it('a scene action of a module that is not part of the game stops at a notice for that module', () => {
    const game = play(story);
    expect(game.run.phase).toBe('text');
    game.read();
    expect(game.run).toMatchObject({ scene: 'start', phase: 'module', pending: { module: 'counter', type: 'count_up' }, nextAction: 0 });
    const stopped = game.state;
    expect(game.do(ADVANCE, tick(100), { type: 'choose', index: 0 }, { type: 'playAgain' })).toBe(stopped);
  });

  it('an input for a module that is not part of the game changes nothing', () => {
    const game = play(story);
    const before = game.state;
    expect(game.do({ type: 'module', module: 'counter', input: 5 })).toBe(before);
  });

  it('a module runs its actions, keeps its own slice of the state and can present text', () => {
    const game = play(story, { modules: [coreRuntime, counter] });
    expect(game.run.modules).toEqual({ counter: { n: 0 } });
    game.read();
    expect(game.run).toMatchObject({ scene: 'start2', modules: { counter: { n: 2 } }, blocks: ['Count is 2.'], presented: [] });
    game.read();
    expect(game.run.phase).toBe('choices');
  });

  it('a module handles its own inputs', () => {
    const game = play(story, { modules: [coreRuntime, counter] });
    game.do({ type: 'module', module: 'counter', input: 7 });
    expect(slice(game.state)).toBe(7);
  });

  it('a reset returns module slices to their start', () => {
    const game = play(story, { modules: [coreRuntime, counter] });
    game.read();
    expect(slice(game.state)).toBe(2);
    game.do({ type: 'restart', full: false });
    expect(slice(game.state)).toBe(0);
  });

  it('two modules cannot share an id', () => {
    expect(() => testContext(story, { modules: [counter, counter] })).toThrow(/registered twice/);
  });
});
