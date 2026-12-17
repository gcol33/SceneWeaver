import type { Story } from '../story/types.ts';
import { STATE_VERSION, type GameState } from './state.ts';
import { validateState } from './validate.ts';

const SAVE_FORMAT = 'sceneweaver-save';

/** A save that cannot be loaded, with the reason in words for the player. */
export class SaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveError';
  }
}

/**
 * Upgrades a state written with an older state version to the next version.
 * `MIGRATIONS[n]` takes a version `n` state to version `n + 1`.
 */
export type Migration = (state: unknown) => unknown;

export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/** A game state as text: the state itself with what is needed to recognise and upgrade it. */
export function serializeState(state: GameState, story: Story): string {
  return JSON.stringify({ format: SAVE_FORMAT, version: state.version, story: story.title, state });
}

/**
 * Reads a save back into a state. Refuses, with the reason, anything that is
 * not a save of this story, is newer than this engine, or does not validate
 * after the migrations have brought it to the current version.
 */
export function deserializeState(
  serialized: string,
  story: Story,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  currentVersion: number = STATE_VERSION,
): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new SaveError('The save is damaged: it is not readable data.');
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as { format?: unknown }).format !== SAVE_FORMAT) {
    throw new SaveError('This is not a SceneWeaver save.');
  }
  const save = parsed as { version?: unknown; story?: unknown; state?: unknown };
  if (save.story !== story.title) {
    throw new SaveError(`The save belongs to another story ("${String(save.story)}"), not to "${story.title}".`);
  }
  if (typeof save.version !== 'number' || !Number.isInteger(save.version) || save.version < 1) {
    throw new SaveError('The save is damaged: it has no version.');
  }
  if (save.version > currentVersion) {
    throw new SaveError(`The save was written by a newer version of the game (save version ${save.version}, this game reads up to ${currentVersion}).`);
  }
  let state = save.state;
  for (let version = save.version; version < currentVersion; version++) {
    const migrate = migrations[version];
    if (migrate === undefined) throw new SaveError(`The save is too old: version ${version} saves can no longer be upgraded.`);
    state = migrate(state);
  }
  const problems = validateState(state, story);
  if (problems.length > 0) {
    throw new SaveError(`The save is damaged or belongs to a different version of the story: ${problems.slice(0, 3).join('; ')}.`);
  }
  return state as GameState;
}

/** Where saves are kept. `localStorage` satisfies it. */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const AUTOSAVE_SLOT = 'auto';

/** Named save slots of one story in a storage. */
export class SaveSlots {
  readonly #storage: SaveStorage;
  readonly #story: Story;

  constructor(storage: SaveStorage, story: Story) {
    this.#storage = storage;
    this.#story = story;
  }

  #key(slot: string): string {
    return `sceneweaver:${this.#story.title}:${slot}`;
  }

  has(slot: string): boolean {
    return this.#storage.getItem(this.#key(slot)) !== null;
  }

  save(slot: string, state: GameState): void {
    this.#storage.setItem(this.#key(slot), serializeState(state, this.#story));
  }

  /** The state in a slot, or null when the slot is empty. Throws `SaveError` for a save that cannot be used. */
  load(slot: string): GameState | null {
    const serialized = this.#storage.getItem(this.#key(slot));
    return serialized === null ? null : deserializeState(serialized, this.#story);
  }

  clear(slot: string): void {
    this.#storage.removeItem(this.#key(slot));
  }
}
