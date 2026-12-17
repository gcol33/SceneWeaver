import { describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/game/reducer.ts';
import { AUTOSAVE_SLOT, deserializeState, SaveError, SaveSlots, serializeState, type SaveStorage } from '../../src/game/save.ts';
import type { GameState } from '../../src/game/state.ts';
import { validateState } from '../../src/game/validate.ts';
import { testContext } from '../support/context.ts';
import { readToEnd } from '../support/explore.ts';
import { scene, storyOf } from '../support/game-fixture.ts';

const STORY = storyOf(
  {
    start: scene('id: start\nset_flags:\n  - f\nset_key_flags:\n  - k\nadd_items:\n  - Lamp\n  - name: Coin\n    type: consumable\n    count: 2', 'Hi.\n\n---\n\nMore.\n\n### Choices\n\n- Pay (uses: Coin) (requires: f, k) (sfx: s.mp3) → start\n- End (require_items: Lamp) → end\n- Fight → fight'),
    end: scene('id: end\ndeath_flag: fell', 'Done.'),
    fight: scene('id: fight\nactions:\n  - type: start_battle\n    enemy_id: rat\n    win_target: end\n    lose_target: end', 'A rat.'),
  },
  { extra: { 'assets/sfx/s.mp3': '' } },
);
const CONTEXT = testContext(STORY);

/** A state with history, a sound, read marks and changed settings. */
function playedState(): GameState {
  let state = newGame(CONTEXT, 7);
  state = reduce(state, { type: 'set', settings: { speed: 'fast', skip: true } }, CONTEXT);
  state = readToEnd(state, CONTEXT);
  state = reduce(state, { type: 'choose', index: 0 }, CONTEXT);
  state = reduce(state, { type: 'tick', dtMs: 15 }, CONTEXT);
  return state;
}

function memoryStorage(): SaveStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

function reasonOf(serialized: string, ...rest: unknown[]): string {
  try {
    (deserializeState as (...args: unknown[]) => unknown)(serialized, STORY, ...rest);
  } catch (error) {
    if (error instanceof SaveError) return error.message;
    throw error;
  }
  throw new Error('The save loaded');
}

/** A saved state as loose data that a test may damage in any way. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

/** A save of `playedState` with its state changed by `edit`. */
function tampered(edit: (state: Loose) => void): string {
  const save = JSON.parse(serializeState(playedState(), STORY)) as { state: Loose };
  edit(save.state);
  return JSON.stringify(save);
}

describe('saves', () => {
  it('a save is the state with a format mark, the schema version and the story title', () => {
    const state = playedState();
    expect(JSON.parse(serializeState(state, STORY))).toEqual({ format: 'sceneweaver-save', version: 1, story: 'Fixture', state });
  });

  it('loading a save gives back exactly the state that was saved', () => {
    for (const state of [newGame(CONTEXT, 1), playedState(), readToEnd(reduce(readToEnd(playedState(), CONTEXT), { type: 'choose', index: 2 }, CONTEXT), CONTEXT)]) {
      const loaded = deserializeState(serializeState(state, STORY), STORY);
      expect(loaded).toEqual(state);
      expect(serializeState(loaded, STORY)).toBe(serializeState(state, STORY));
    }
  });

  it('a loaded game plays on exactly like the one that was saved', () => {
    const state = playedState();
    const loaded = deserializeState(serializeState(state, STORY), STORY);
    const next = (from: GameState): GameState => reduce(readToEnd(from, CONTEXT), { type: 'choose', index: 1 }, CONTEXT);
    expect(next(loaded)).toEqual(next(state));
  });
});

describe('refusing saves that cannot be used', () => {
  it.each([
    ['text that is not JSON', '{"format": "sceneweaver-save", "ver', /^The save is damaged: it is not readable data\.$/],
    ['an empty string', '', /not readable data/],
    ['JSON that is not a save', '{"hello": 1}', /^This is not a SceneWeaver save\.$/],
    ['JSON null', 'null', /not a SceneWeaver save/],
    ['a list', '[1, 2]', /not a SceneWeaver save/],
  ])('%s', (_, serialized, reason) => {
    expect(reasonOf(serialized)).toMatch(reason);
  });

  it('a save of another story', () => {
    const other = { ...STORY, title: 'Other' };
    expect(reasonOf(serializeState(playedState(), other))).toBe('The save belongs to another story ("Other"), not to "Fixture".');
  });

  it('a save without a usable version', () => {
    for (const version of [undefined, '1', 0, 1.5, null]) {
      const save = { ...JSON.parse(serializeState(playedState(), STORY)), version } as object;
      expect(reasonOf(JSON.stringify(save))).toBe('The save is damaged: it has no version.');
    }
  });

  it('a save from a newer engine', () => {
    const save = { ...JSON.parse(serializeState(playedState(), STORY)), version: 2 } as object;
    expect(reasonOf(JSON.stringify(save))).toBe('The save was written by a newer version of the game (save version 2, this game reads up to 1).');
  });

  it.each<[string, (state: Loose) => void, RegExp]>([
    ['a scene the story does not have', (state) => (state.run.scene = 'attic'), /state\.run\.scene names a scene the story does not have: "attic"/],
    ['a missing part', (state) => delete state.run.flags, /state\.run\.flags is missing/],
    ['a part that is not known', (state) => (state.run.cheats = true), /state\.run\.cheats is not a known field/],
    ['a value of the wrong kind', (state) => (state.run.block = 'two'), /state\.run\.block must be a whole number of at least 0/],
    ['a block past the text of the visit', (state) => (state.run.block = 9), /state\.run\.block 9 is past the 2 text blocks of the visit/],
    ['a negative item count', (state) => (state.run.inventory.consumables.Coin = -1), /state\.run\.inventory\.consumables\.Coin must be a whole number of at least 1/],
    ['flags out of order', (state) => (state.run.flags = ['b', 'a']), /state\.run\.flags must be sorted without repeats/],
    ['an unknown phase', (state) => (state.run.phase = 'paused'), /state\.run\.phase must be one of/],
    ['a module phase without a pending action', (state) => (state.run.phase = 'module'), /state\.run\.pending must be set exactly in phase "module"/],
    ['an ending phase in a scene that is not an ending', (state) => (state.run.phase = 'ending'), /is not an ending/],
    ['a damaged entry in the history', (state) => (state.history[0].scene = 'attic'), /state\.history\[0\]\.scene names a scene/],
    ['settings of the wrong kind', (state) => (state.settings.speed = 'ludicrous'), /state\.settings\.speed must be one of/],
    ['a damaged reveal', (state) => (state.run.reveal.count = -3), /state\.run\.reveal\.count/],
    ['a state that is not an object', (state) => Object.keys(state).forEach((key) => Reflect.deleteProperty(state, key)), /is missing/],
  ])('a state with %s', (_, edit, reason) => {
    const message = reasonOf(tampered(edit));
    expect(message).toMatch(/^The save is damaged or belongs to a different version of the story: /);
    expect(message).toMatch(reason);
  });

  it('names at most three problems', () => {
    const message = reasonOf(tampered((state) => Object.keys(state.run as object).forEach((key) => Reflect.deleteProperty(state.run as object, key))));
    expect(message.split('; ')).toHaveLength(3);
  });
});

describe('migrations', () => {
  const current = serializeState(playedState(), STORY);
  /** The current save as a version 1 save of an imagined engine whose current version is 3. */
  const old = (): string => {
    const save = JSON.parse(current) as { version: number; state: { settings: Record<string, unknown> } };
    const { speed, ...rest } = save.state.settings;
    save.state.settings = { ...rest, textSpeed: speed };
    return JSON.stringify(save);
  };
  const migrations = {
    1: (state: unknown) => {
      const { settings, ...rest } = state as { settings: { textSpeed: unknown } };
      const { textSpeed, ...kept } = settings;
      return { ...rest, settings: { ...kept, speed: textSpeed }, migratedFrom1: true };
    },
    2: (state: unknown) => {
      const { migratedFrom1, ...rest } = state as { migratedFrom1: boolean };
      if (!migratedFrom1) throw new Error('Migration 1 did not run before migration 2');
      return rest;
    },
  };

  it('runs every migration from the save version up to the current one, in order, then validates', () => {
    const loaded = deserializeState(old(), STORY, migrations, 3);
    expect(loaded).toEqual({ ...playedState() });
  });

  it('runs no migration on a save of the current version', () => {
    const save = { ...JSON.parse(current), version: 3 } as object;
    expect(deserializeState(JSON.stringify(save), STORY, migrations, 3)).toEqual(playedState());
  });

  it('refuses a save that is older than the oldest migration', () => {
    expect(reasonOf(old(), { 2: migrations[2] }, 3)).toBe('The save is too old: version 1 saves can no longer be upgraded.');
  });

  it('refuses a save whose migration result does not validate', () => {
    expect(reasonOf(old(), { 1: (state: unknown) => state, 2: (state: unknown) => state }, 3)).toMatch(/state\.settings\.speed is missing/);
  });
});

describe('SaveSlots', () => {
  it('saves and loads per slot and story', () => {
    const storage = memoryStorage();
    const slots = new SaveSlots(storage, STORY);
    const auto = newGame(CONTEXT, 1);
    const manual = playedState();
    expect(slots.has(AUTOSAVE_SLOT)).toBe(false);
    expect(slots.load(AUTOSAVE_SLOT)).toBeNull();
    slots.save(AUTOSAVE_SLOT, auto);
    slots.save('1', manual);
    expect(slots.load(AUTOSAVE_SLOT)).toEqual(auto);
    expect(slots.load('1')).toEqual(manual);
    expect([...storage.items.keys()]).toEqual(['sceneweaver:Fixture:auto', 'sceneweaver:Fixture:1']);
    expect(new SaveSlots(storage, { ...STORY, title: 'Other' }).has('1')).toBe(false);
    slots.clear('1');
    expect(slots.has('1')).toBe(false);
  });

  it('refuses a damaged slot with the reason and leaves it in place', () => {
    const storage = memoryStorage();
    const slots = new SaveSlots(storage, STORY);
    storage.setItem('sceneweaver:Fixture:1', 'garbage');
    expect(() => slots.load('1')).toThrow(SaveError);
    expect(slots.has('1')).toBe(true);
  });
});

describe('validateState', () => {
  it('accepts every state the game produces', () => {
    expect(validateState(playedState(), STORY)).toEqual([]);
  });

  it('rejects values that are not a state at all', () => {
    for (const value of [null, undefined, 3, 'state', []]) expect(validateState(value, STORY)).not.toEqual([]);
  });
});
