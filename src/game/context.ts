import type { Choice, Story } from '../story/types.ts';
import type { Page } from '../text/layout.ts';
import type { GameState } from './state.ts';

/** What running one scene action leads to. */
export type ActionResult =
  | { readonly kind: 'module'; readonly state: GameState }
  /** The scene goes on with its next action. */
  | { readonly kind: 'continue'; readonly state: GameState }
  /** Another scene is entered; later actions of this scene do not run. */
  | { readonly kind: 'goto'; readonly state: GameState; readonly target: string }
  /** The scene shows these text blocks and then these choices instead of its own. */
  | { readonly kind: 'present'; readonly state: GameState; readonly blocks: readonly string[]; readonly choices: readonly Choice[] };

export interface ActionHandler {
  /**
   * `enter`: runs when the scene is entered, before any text, if every action
   * before it has run too. `afterText`: runs once the scene's text is read.
   */
  readonly when: 'enter' | 'afterText';
  run(state: GameState, data: Readonly<Record<string, unknown>>, context: GameContext): ActionResult;
}

export interface ModuleScreen {
  title: string;
  log: [string, string];
  buttons: { label: string; input: string; disabled?: boolean }[];
  cards?: string[];
  background?: string;
  music?: string;
  battle?: {
    turn: number;
    status?: string;
    charge?: number;
    playerStagger?: number;
    ally?: string;
    allyName?: string;
    hero: string;
    foe: string;
    taunt: string;
    rolls: [number | null, number | null];
    health: [number, number];
    mana: number;
    stagger: number;
  };
}

/** The playing half of a module: what its scene actions do and the state it keeps. */
export interface ModuleRuntime {
  readonly id: string;
  /** Handlers of the module's scene actions, by action type. */
  readonly actions: Readonly<Record<string, ActionHandler>>;
  /** The module's state slice at the start of a run. Absent: the module keeps no state. */
  readonly initialSlice?: (previous?: unknown) => unknown;
  readonly screen?: (state: GameState, context: GameContext) => ModuleScreen;
  readonly tick?: (state: GameState, dtMs: number, context: GameContext) => GameState;
  /** Handles the module's own inputs (`{ type: 'module', module, input }`). */
  readonly reduce?: (state: GameState, input: unknown, context: GameContext) => GameState;
}

/** The modules a game runs with. A scene action whose module is absent stops at a notice. */
export class RuntimeRegistry {
  readonly #modules = new Map<string, ModuleRuntime>();

  constructor(modules: readonly ModuleRuntime[]) {
    for (const module of modules) {
      if (this.#modules.has(module.id)) throw new Error(`Module "${module.id}" is registered twice`);
      this.#modules.set(module.id, module);
    }
  }

  module(id: string): ModuleRuntime | undefined {
    return this.#modules.get(id);
  }

  handler(moduleId: string, type: string): ActionHandler | undefined {
    return this.#modules.get(moduleId)?.actions[type];
  }

  /** The state slices of all modules at the start of a run. */
  initialSlices(previous?: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const slices: Record<string, unknown> = {};
    for (const module of this.#modules.values()) {
      if (module.initialSlice !== undefined) slices[module.id] = module.initialSlice(previous?.[module.id]);
    }
    return slices;
  }
}

/** Everything the reducer reads besides the state and the action. All of it is fixed data. */
export interface GameContext {
  readonly combat?: { style: string; grade?: number; roll?: number; damage?: number; status?: boolean; terrain?: string };
  readonly story: Story;
  readonly modules: RuntimeRegistry;
  /** The laid-out pages of a story text block under the current theme and orientation. */
  pages(source: string): readonly Page[];
}
