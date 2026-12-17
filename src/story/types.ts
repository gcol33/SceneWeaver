/**
 * The compiled story: what the compiler writes to `story.json` and the state
 * machine plays. Plain data, no behaviour.
 */

export const STORY_FORMAT_VERSION = 1;

/** A name that must (or, negated, must not) be present. */
export interface Term {
  readonly name: string;
  readonly negated: boolean;
}

/** Conditions on the player's flags, items and skills. All must hold. */
export interface Requirement {
  readonly flags: readonly Term[];
  readonly items: readonly Term[];
  readonly skills: readonly Term[];
}

export const NO_REQUIREMENT: Requirement = Object.freeze({ flags: [], items: [], skills: [] });

export type ItemKind = 'key' | 'consumable';

/** One change to the player's flags, items or skills. */
export type Effect =
  | { readonly kind: 'setFlag'; readonly flag: string }
  | { readonly kind: 'clearFlag'; readonly flag: string }
  /** Key flags survive "play again"; only a full reset clears them. */
  | { readonly kind: 'setKeyFlag'; readonly flag: string }
  | { readonly kind: 'addItem'; readonly item: string; readonly itemKind: ItemKind; readonly count: number }
  | { readonly kind: 'removeItem'; readonly item: string }
  | { readonly kind: 'addSkill'; readonly skill: string };

export interface Sprite {
  /** Asset path relative to the game root. */
  readonly file: string;
  /** Centre of the sprite as a fraction of the stage width, 0 to 1; null = default position. */
  readonly x: number | null;
  /** Bottom of the sprite as a fraction of the stage height, 0 to 1; null = default position. */
  readonly y: number | null;
  readonly scale: number;
}

/** An action declared in a scene's frontmatter, owned by the module that registered its type. */
export interface SceneAction {
  readonly module: string;
  readonly type: string;
  /** The action's fields as its module's schema decoded them. */
  readonly data: Readonly<Record<string, unknown>>;
}

export function choiceLabel(label: string, effects: readonly Effect[]): string {
  const uses = effects.flatMap(effect => effect.kind === 'removeItem' ? [effect.item] : []);
  return uses.length ? label + ' [Uses: ' + uses.join(', ') + ']' : label;
}

export interface Choice {
  readonly label: string;
  readonly target: string;
  readonly requires: Requirement;
  /** Applied when the choice is taken, before the target scene is entered. */
  readonly effects: readonly Effect[];
  /** Sound effect played when the choice is taken; asset path or null. */
  readonly sfx: string | null;
  /** Module annotations such as `(battle: attack)`, keyed by annotation name. */
  readonly annotations: Readonly<Record<string, unknown>>;
}

/** An extra closing text block, chosen when the scene is entered. */
export interface Flavor {
  readonly text: string;
  /** Eligible only while this is the remembered cause; null = eligible when no flavour matches the cause. */
  readonly cause: string | null;
}

export interface Ending {
  /** Headline of the ending screen; null = the game's default headline. */
  readonly title: string | null;
  /** Whether the ending screen (headline and "play again") is shown. */
  readonly restart: boolean;
}

export type ReadTracking = 'normal' | 'none';

export interface Scene {
  readonly id: string;
  /** Source file relative to the game root, for messages. */
  readonly file: string;
  readonly background: string | null;
  readonly music: string | null;
  readonly sprites: readonly Sprite[];
  /** Applied in order when the scene is entered. */
  readonly effects: readonly Effect[];
  /**
   * Remembered when the scene is entered, e.g. what the player died of.
   * Flavour texts of a later scene can ask for it.
   */
  readonly cause: string | null;
  /**
   * The scene's text. Each variant is a list of text blocks; a scene with
   * several variants shows one, picked at random when it is entered.
   */
  readonly variants: readonly (readonly string[])[];
  readonly flavors: readonly Flavor[];
  readonly actions: readonly SceneAction[];
  readonly choices: readonly Choice[];
  /** Set when the scene has neither choices nor actions: the story ends here. */
  readonly ending: Ending | null;
  /** `none`: blocks are never marked as read, so skip mode stops at every visit. */
  readonly readTracking: ReadTracking;
  /** The story text box is not shown; the background fills the stage. */
  readonly hideTextBox: boolean;
  /** One line shown over the background, e.g. on a credits screen. */
  readonly caption: string | null;
}

export interface Artwork {
  /** Horizontal focus as a fraction of image width. */
  readonly focus: number;
  /** Eye line and leftmost gesture in image widths. Maximum widths use stage pixels. */
  readonly fighter?: { eyeLine: number; leftEdge: number; portrait: number; landscape: number };
  readonly group?: boolean;
}

export interface PlayerOptions {
  readonly wakePrefix?: string;
  readonly theme?: string;
  readonly gate?: { password: string; messages: readonly string[] };
  readonly icons?: Readonly<Record<string, string>>;
  readonly allies?: Readonly<Record<string, string>>;
  readonly sounds?: Readonly<Record<string, string>>;
}

export interface Story {
  readonly player?: PlayerOptions;
  readonly artwork?: Readonly<Record<string, Artwork>>;
  readonly content?: Readonly<Record<string, unknown>>;
  readonly formatVersion: number;
  readonly title: string;
  /** Scene a new game starts in. */
  readonly start: string;
  /** Scene "play again" leads to from an ending. */
  readonly restart: string;
  /** Music of scenes that declare none; asset path or null for silence. */
  readonly defaultMusic: string | null;
  /** Headline of endings that declare no title. */
  readonly defaultEndingTitle: string;
  readonly scenes: Readonly<Record<string, Scene>>;
}

export function sceneOf(story: Story, id: string): Scene {
  const scene = story.scenes[id];
  if (scene === undefined) throw new Error(`Story has no scene "${id}"`);
  return scene;
}
