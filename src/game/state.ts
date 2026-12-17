import type { Choice } from '../story/types.ts';
import { REVEAL_START, type RevealState } from '../text/reveal.ts';

export const STATE_VERSION = 1;

export interface Inventory {
  /** Kept across "play again". Sorted. */
  readonly keyItems: readonly string[];
  /** Item name to count (always at least 1). Lost on "play again". */
  readonly consumables: Readonly<Record<string, number>>;
  /** Kept across "play again". Sorted. */
  readonly skills: readonly string[];
}

/**
 * What the player is looking at.
 * - `text`: a page of a text block, possibly still revealing.
 * - `choices`: the scene's text is read and its choices are offered.
 * - `ending`: the story ended in this scene.
 * - `module`: a scene action handed over to a module; `pending` names it.
 */
export type Phase = 'text' | 'choices' | 'ending' | 'module';

/** The part of the game state that "back" restores. */
export interface RunState {
  readonly scene: string;
  /** The text blocks of this visit: the scene's variant, its flavour, or what an action presented. */
  readonly blocks: readonly string[];
  /** Choices an action presented in place of the scene's own. */
  readonly presented: readonly Choice[] | null;
  readonly block: number;
  readonly page: number;
  readonly reveal: RevealState;
  /** The block on screen had been read before this visit. */
  readonly blockWasRead: boolean;
  /** Milliseconds since the page on screen finished revealing. */
  readonly idleMs: number;
  readonly phase: Phase;
  /** Index of the scene action that runs next once the text is read. */
  readonly nextAction: number;
  /** The scene action that waits for its module; set only in phase `module`. */
  readonly pending: { readonly module: string; readonly type: string } | null;
  /** Sorted. Cleared by "play again". */
  readonly flags: readonly string[];
  /** Sorted. Cleared only by a full reset. */
  readonly keyFlags: readonly string[];
  readonly inventory: Inventory;
  /** Cause remembered from the last scene that declared one. */
  readonly cause: string | null;
  readonly rngSeed: number;
  /** State slices of modules, by module id. */
  readonly modules: Readonly<Record<string, unknown>>;
}

export type TextSpeed = 'normal' | 'fast';

export interface Settings {
  readonly speed: TextSpeed;
  /** Continue by itself a moment after each page is revealed. */
  readonly auto: boolean;
  /** Rush through text that has been read before. */
  readonly skip: boolean;
}

/** A sound effect to play once; `serial` changes with every new one. */
export interface SoundCue {
  readonly serial: number;
  readonly file: string;
}

/** The whole game state: plain data that survives `JSON.stringify` unchanged. */
export interface GameState {
  readonly version: number;
  readonly run: RunState;
  /** Runs to return to with "back", oldest first. */
  readonly history: readonly RunState[];
  /** Keys `scene:block` of the text blocks that have been shown. */
  readonly read: Readonly<Record<string, true>>;
  readonly settings: Settings;
  readonly sound: SoundCue | null;
}

export const DEFAULT_SETTINGS: Settings = Object.freeze({ speed: 'normal', auto: false, skip: false });

export const EMPTY_INVENTORY: Inventory = Object.freeze({ keyItems: [], consumables: {}, skills: [] });

/** Runs kept for "back". */
export const HISTORY_LIMIT = 50;

export function readKey(scene: string, block: number): string {
  return `${scene}:${block}`;
}

/** A run that has not entered any scene yet; `enterScene` turns it into a playable one. */
export function blankRun(seed: number, modules: Readonly<Record<string, unknown>>): RunState {
  return {
    scene: '',
    blocks: [],
    presented: null,
    block: 0,
    page: 0,
    reveal: REVEAL_START,
    blockWasRead: false,
    idleMs: 0,
    phase: 'choices',
    nextAction: 0,
    pending: null,
    flags: [],
    keyFlags: [],
    inventory: EMPTY_INVENTORY,
    cause: null,
    rngSeed: seed >>> 0,
    modules,
  };
}
