import { posix } from 'node:path';
import { CAPTION_SLOT, CHOICE_SLOT, ENDING_TITLE_SLOT, STORY_SLOT } from '../story/slots.ts';
import {
  STORY_FORMAT_VERSION,
  type Choice,
  type Effect,
  type Requirement,
  type Scene,
  type SceneAction,
  type Story,
  type Term,
} from '../story/types.ts';
import { Diagnostics, type Diagnostic } from './diagnostics.ts';
import {
  decodeEntries,
  f,
  type AssetKind,
  type DecodeContext,
  type Field,
  type InferFields,
  type NameMode,
  type NameSpace,
  type TextUse,
} from './fields.ts';
import { SchemaRegistry, type ModuleSchema } from './module-schema.ts';
import { splitSceneFile, type SceneFile, type SourceChoice } from './scene-file.ts';
import type { YamlNode, YamlScalar } from './yaml.ts';

/** Read access to a game's files; paths are relative to the game root with forward slashes. */
export interface GameFiles {
  /** Names of the files directly inside a folder. */
  list(dir: string): string[];
  readText(path: string): string;
  exists(path: string): boolean;
}

/** What the compiler is told about a game beyond its scene files. */
export interface GameConfig {
  readonly title: string;
  /** Folder of the scene files. */
  readonly scenesDir: string;
  /** Folder each kind of asset is named relative to. */
  readonly assetDirs: Readonly<Record<AssetKind, string>>;
  readonly start: string;
  /** Scene "play again" leads to. */
  readonly restart: string;
  /** Music file (in the music folder) of scenes that declare none; null for silence. */
  readonly defaultMusic: string | null;
  readonly defaultEndingTitle: string;
}

/** The fixed text slots of the game screen, as far as the compiler needs them. */
export interface SlotFacts {
  /** Names of the slots a text field may be drawn in. */
  readonly names: readonly string[];
  /** Number of choice buttons the screen has. */
  readonly choiceSlots: number;
}

/** A text of the story with where it came from. */
export interface StoryText extends TextUse {
  /** Scene the text belongs to; null for texts of the engine or the game config. */
  readonly scene: string | null;
  readonly file: string;
}

export interface CompileOptions {
  readonly config: GameConfig;
  readonly files: GameFiles;
  readonly modules: readonly ModuleSchema[];
  readonly slots: SlotFacts;
}

export interface CompileResult {
  /** Null when there are errors. */
  readonly story: Story | null;
  readonly diagnostics: readonly Diagnostic[];
  /** Every text the player can see, for the glyph and fit checks. */
  readonly texts: readonly StoryText[];
  /** Every asset the story names, as paths from the game root. */
  readonly assets: readonly string[];
}

/** Separates the text blocks inside one `random_texts` entry. */
const VARIANT_BLOCK_SEPARATOR = '|||';

const spriteField = f.object(
  {
    file: f.asset('sprite'),
    x: f.optional(f.number({ min: 0 }), null),
    y: f.optional(f.number({ min: 0 }), null),
  },
  { shorthand: 'file' },
);

const itemField = f.object(
  {
    name: f.name('item', 'write'),
    type: f.optional(f.itemKind(), 'key'),
    count: f.optional(f.int({ min: 1 }), 1),
  },
  { shorthand: 'name' },
);

const flavorField = f.object(
  {
    text: f.string(),
    requires: f.optional(f.name('cause', 'read'), null),
  },
  { shorthand: 'text' },
);

/** The frontmatter fields of a scene, apart from `id` and from `actions`, which modules define. */
const sceneFields = {
  bg: f.optional(f.asset('background'), null),
  music: f.optional(f.asset('music'), null),
  chars: f.optional(f.list(spriteField), []),
  set_flags: f.optional(f.list(f.name('flag', 'write')), []),
  clear_flags: f.optional(f.list(f.name('flag', 'clear')), []),
  set_key_flags: f.optional(f.list(f.name('flag', 'write')), []),
  add_items: f.optional(f.list(itemField), []),
  /** Items taken from the player when the scene is entered. */
  use_items: f.optional(f.list(f.name('item', 'read')), []),
  ending_title: f.optional(f.text('ui', ENDING_TITLE_SLOT, 'ending title'), null),
  death_flag: f.optional(f.name('cause', 'write'), null),
  no_restart: f.optional(f.boolean(), false),
  hide_textbox: f.optional(f.boolean(), false),
  credits_text: f.optional(f.text('ui', CAPTION_SLOT, 'caption'), null),
  random_texts: f.optional(f.list(f.string()), []),
  random_flavor: f.optional(f.list(flavorField), []),
  no_read_tracking: f.optional(f.boolean(), false),
};

type SceneFrontmatter = InferFields<typeof sceneFields>;

/** Annotations every choice may carry; modules add theirs through the registry. */
const coreChoiceAnnotations = {
  requires: f.terms('flag'),
  require_items: f.terms('item'),
  require_skills: f.terms('skill'),
  sets: f.names('flag', 'write'),
  /** Items the choice needs and consumes. */
  uses: f.names('item', 'read'),
  sfx: f.asset('sfx'),
} satisfies Record<string, Field<unknown>>;

type CoreAnnotations = Partial<InferFields<typeof coreChoiceAnnotations>>;

const ANNOTATION = /\(([A-Za-z_]+):\s*([^()]*)\)/g;
const ARROW = /\s(?:→|->)\s/g;

interface NameUse {
  readonly name: string;
  readonly mode: NameMode;
  readonly file: string;
  readonly line: number;
}

interface SceneRef {
  readonly from: string;
  readonly to: string;
  readonly what: string;
  readonly file: string;
  readonly line: number;
}

class Compilation {
  readonly diagnostics = new Diagnostics();
  readonly texts: StoryText[] = [];
  readonly assets = new Set<string>();
  readonly sceneRefs: SceneRef[] = [];
  readonly names: Record<NameSpace, NameUse[]> = { flag: [], item: [], skill: [], cause: [] };
  readonly #options: CompileOptions;
  readonly #registry: SchemaRegistry;

  constructor(options: CompileOptions) {
    this.#options = options;
    this.#registry = new SchemaRegistry(options.modules);
  }

  /** Resolves an asset name against its folder; reports it when it leaves the game or does not exist. */
  resolveAsset(kind: AssetKind, name: string, file: string, line: number): string {
    const path = posix.normalize(posix.join(this.#options.config.assetDirs[kind], name));
    if (name === '' || path.startsWith('..') || posix.isAbsolute(path)) {
      this.diagnostics.error('missing-asset', file, line, `"${name}" is not a file inside the game folder`);
      return path;
    }
    if (!this.#options.files.exists(path)) {
      this.diagnostics.error('missing-asset', file, line, `${kind} file "${name}" does not exist (looked for ${path})`);
    }
    this.assets.add(path);
    return path;
  }

  #context(sceneId: string, file: string): DecodeContext {
    return {
      error: (code, line, message) => this.diagnostics.error(code, file, line, message),
      sceneRef: (to, what, line) => this.sceneRefs.push({ from: sceneId, to, what, file, line }),
      asset: (kind, name, line) => this.resolveAsset(kind, name, file, line),
      nameUse: (space, name, mode, line) => this.names[space].push({ name, mode, file, line }),
      text: (use) => {
        if (use.slot !== null && !this.#options.slots.names.includes(use.slot)) {
          throw new Error(`Text field "${use.what}" names slot "${use.slot}", which the game screen does not have`);
        }
        this.texts.push({ ...use, scene: sceneId, file });
      },
    };
  }

  #decodeActions(node: YamlNode, ctx: DecodeContext): SceneAction[] {
    if (node.kind !== 'seq') {
      ctx.error('wrong-type', node.line, 'Expected "actions" to be a list of "- type: …" entries');
      return [];
    }
    const actions: SceneAction[] = [];
    for (const item of node.items) {
      const typeEntry = item.kind === 'map' ? item.entries.find((entry) => entry.key === 'type') : undefined;
      if (item.kind !== 'map' || typeEntry === undefined || typeEntry.value.kind !== 'scalar') {
        ctx.error('wrong-type', item.line, 'An action is a mapping that starts with "type: …"');
        continue;
      }
      const type = typeEntry.value.text;
      const owner = this.#registry.action(type);
      if (owner === undefined) {
        ctx.error('unknown-action', typeEntry.line, `Unknown action type "${type}". Known types: ${this.#registry.actionTypes.join(', ')}`);
        continue;
      }
      const data = decodeEntries(
        item.entries.filter((entry) => entry !== typeEntry),
        owner.fields,
        item.line,
        ctx,
      );
      actions.push({ module: owner.module, type, data });
    }
    return actions;
  }

  #decodeChoice(source: SourceChoice, index: number, ctx: DecodeContext): Choice | null {
    const arrows = [...source.text.matchAll(ARROW)];
    const arrow = arrows.at(-1);
    if (arrow === undefined) {
      ctx.error('choice-syntax', source.line, `A choice is written "- Label → scene_id", got: ${source.text}`);
      return null;
    }
    const target = source.text.slice(arrow.index + arrow[0].length).trim();
    let label = source.text.slice(0, arrow.index);
    if (target === '' || /\s/.test(target)) {
      ctx.error('choice-syntax', source.line, `The text after the arrow must be one scene id, got: "${target}"`);
      return null;
    }
    ctx.sceneRef(target, `choice ${index + 1} target`, source.line);

    const core: Record<string, unknown> = {};
    const annotations: Record<string, unknown> = {};
    for (const match of source.text.slice(0, arrow.index).matchAll(ANNOTATION)) {
      const name = match[1] as string;
      const value: YamlScalar = { kind: 'scalar', text: (match[2] as string).trim(), quoted: false, line: source.line };
      const coreField = (coreChoiceAnnotations as Record<string, Field<unknown>>)[name];
      const moduleField = this.#registry.annotation(name);
      const field = coreField ?? moduleField;
      if (field === undefined) {
        const known = [...Object.keys(coreChoiceAnnotations), ...this.#registry.annotationNames].join(', ');
        ctx.error('unknown-annotation', source.line, `Unknown choice annotation "(${name}: …)". Known annotations: ${known}`);
        continue;
      }
      const store = coreField !== undefined ? core : annotations;
      if (name in store) ctx.error('choice-syntax', source.line, `Annotation "(${name}: …)" is given twice`);
      store[name] = field.decode(value, ctx);
      label = label.replace(match[0], ' ');
    }
    label = label.replace(/\s+/g, ' ').trim();
    if (label === '') {
      ctx.error('choice-syntax', source.line, 'A choice needs a label before the arrow');
      return null;
    }
    ctx.text({ text: label, role: 'ui', slot: CHOICE_SLOT, paged: false, what: `choice ${index + 1}`, line: source.line });

    const given = core as CoreAnnotations;
    const uses = given.uses ?? [];
    const requires: Requirement = {
      flags: given.requires ?? [],
      items: [...(given.require_items ?? []), ...uses.map((name): Term => ({ name, negated: false }))],
      skills: given.require_skills ?? [],
    };
    const effects: Effect[] = [
      ...(given.sets ?? []).map((flag): Effect => ({ kind: 'setFlag', flag })),
      ...uses.map((item): Effect => ({ kind: 'removeItem', item })),
    ];
    return { label, target, requires, effects, sfx: given.sfx ?? null, annotations };
  }

  compileScene(source: SceneFile): Scene {
    const idEntry = source.frontmatter.entries.find((entry) => entry.key === 'id');
    const expectedId = posix.basename(source.file).replace(/\.md$/, '');
    const id = idEntry?.value.kind === 'scalar' ? idEntry.value.text : expectedId;
    const ctx = this.#context(id, source.file);
    if (idEntry === undefined) ctx.error('missing-field', 1, 'Missing required field "id"');
    if (id !== expectedId) {
      this.diagnostics.warning('id-mismatch', source.file, idEntry?.line ?? 1, `Scene id "${id}" differs from the file name "${expectedId}"`);
    }

    const actionsEntry = source.frontmatter.entries.find((entry) => entry.key === 'actions');
    const front = decodeEntries(
      source.frontmatter.entries.filter((entry) => entry !== actionsEntry && entry !== idEntry),
      sceneFields,
      source.frontmatter.line,
      ctx,
    ) as SceneFrontmatter;
    const actions = actionsEntry === undefined ? [] : this.#decodeActions(actionsEntry.value, ctx);

    const lineOf = (key: string): number => source.frontmatter.entries.find((entry) => entry.key === key)?.line ?? 1;
    const storyText = (text: string, what: string, line: number): void =>
      ctx.text({ text, role: 'story', slot: STORY_SLOT, paged: true, what, line });

    let variants: string[][];
    if (front.random_texts.length > 0) {
      if (source.blocks.length > 0) {
        ctx.error('text-conflict', (source.blocks[0] as SceneFile['blocks'][number]).line, 'A scene with "random_texts" cannot also have text blocks');
      }
      variants = front.random_texts.map((entry, v) => {
        const blocks = entry.split(VARIANT_BLOCK_SEPARATOR).map((block) => block.trim()).filter((block) => block !== '');
        if (blocks.length === 0) ctx.error('wrong-type', lineOf('random_texts'), `random_texts entry ${v + 1} is empty`);
        blocks.forEach((block, b) => storyText(block, `random text ${v + 1} block ${b + 1}`, lineOf('random_texts')));
        return blocks;
      });
    } else {
      source.blocks.forEach((block, b) => storyText(block.text, `block ${b + 1}`, block.line));
      variants = [source.blocks.map((block) => block.text)];
    }
    front.random_flavor.forEach((flavor, i) => storyText(flavor.text, `flavour text ${i + 1}`, lineOf('random_flavor')));

    const choices = source.choices
      .map((choice, index) => this.#decodeChoice(choice, index, ctx))
      .filter((choice): choice is Choice => choice !== null);

    const isEnding = choices.length === 0 && actions.length === 0;
    if (!isEnding) {
      for (const key of ['ending_title', 'no_restart'] as const) {
        if (source.frontmatter.entries.some((entry) => entry.key === key)) {
          this.diagnostics.warning('ending-field-ignored', source.file, lineOf(key), `"${key}" has no effect: the scene has choices or actions, so it is not an ending`);
        }
      }
    }

    const effects: Effect[] = [
      ...front.clear_flags.map((flag): Effect => ({ kind: 'clearFlag', flag })),
      ...front.set_flags.map((flag): Effect => ({ kind: 'setFlag', flag })),
      ...front.set_key_flags.map((flag): Effect => ({ kind: 'setKeyFlag', flag })),
      ...front.add_items.map((item): Effect => ({ kind: 'addItem', item: item.name, itemKind: item.type, count: item.count })),
      ...front.use_items.map((item): Effect => ({ kind: 'removeItem', item })),
    ];

    return {
      id,
      file: source.file,
      background: front.bg,
      music: front.music,
      sprites: front.chars,
      effects,
      cause: front.death_flag,
      variants,
      flavors: front.random_flavor.map((flavor) => ({ text: flavor.text, cause: flavor.requires })),
      actions,
      choices,
      ending: isEnding ? { title: front.ending_title, restart: !front.no_restart } : null,
      readTracking: front.no_read_tracking ? 'none' : 'normal',
      hideTextBox: front.hide_textbox,
      caption: front.credits_text,
    };
  }
}

/** Two requirements that can never hold together: one needs a name the other forbids. */
function exclude(a: Requirement, b: Requirement): boolean {
  const clash = (left: readonly Term[], right: readonly Term[]): boolean =>
    left.some((term) => right.some((other) => other.name === term.name && other.negated !== term.negated));
  return clash(a.flags, b.flags) || clash(a.items, b.items) || clash(a.skills, b.skills);
}

/** Size of the largest set of choices no two of which exclude each other. */
export function maxSimultaneousChoices(choices: readonly Choice[]): number {
  let best = 0;
  const grow = (start: number, chosen: Choice[]): void => {
    best = Math.max(best, chosen.length);
    for (let i = start; i < choices.length; i++) {
      const candidate = choices[i] as Choice;
      if (chosen.every((other) => !exclude(other.requires, candidate.requires))) grow(i + 1, [...chosen, candidate]);
    }
  };
  grow(0, []);
  return best;
}

const NAME_LABEL: Readonly<Record<NameSpace, string>> = {
  flag: 'Flag',
  item: 'Item',
  skill: 'Skill',
  cause: 'Ending cause',
};

function checkNames(compilation: Compilation): void {
  for (const space of Object.keys(compilation.names) as NameSpace[]) {
    const uses = compilation.names[space];
    const written = new Set(uses.filter((use) => use.mode === 'write').map((use) => use.name));
    const read = new Set(uses.filter((use) => use.mode === 'read').map((use) => use.name));
    const reported = new Set<string>();
    for (const use of uses) {
      const key = `${use.mode}:${use.name}`;
      if (reported.has(key)) continue;
      if (use.mode === 'read' && !written.has(use.name)) {
        reported.add(key);
        compilation.diagnostics.warning(`${space}-never-set`, use.file, use.line, `${NAME_LABEL[space]} "${use.name}" is read here but never set anywhere`);
      } else if (use.mode === 'write' && space === 'flag' && !read.has(use.name)) {
        reported.add(key);
        compilation.diagnostics.warning('flag-never-read', use.file, use.line, `Flag "${use.name}" is set here but never read anywhere`);
      }
    }
  }
}

function checkGraph(compilation: Compilation, scenes: ReadonlyMap<string, Scene>, config: GameConfig, configFile: string): void {
  for (const ref of compilation.sceneRefs) {
    if (!scenes.has(ref.to)) {
      compilation.diagnostics.error('unknown-target', ref.file, ref.line, `${ref.what} "${ref.to}" is not a scene`);
    }
  }
  const entries: [string, string][] = [
    ['start', config.start],
    ['restart', config.restart],
  ];
  for (const [what, id] of entries) {
    if (!scenes.has(id)) compilation.diagnostics.error('unknown-target', configFile, 0, `The game's ${what} scene "${id}" is not a scene`);
  }

  const targets = new Map<string, string[]>();
  for (const ref of compilation.sceneRefs) targets.set(ref.from, [...(targets.get(ref.from) ?? []), ref.to]);
  const reached = new Set<string>();
  const queue = entries.map(([, id]) => id).filter((id) => scenes.has(id));
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    for (const target of targets.get(id) ?? []) if (scenes.has(target)) queue.push(target);
  }
  for (const scene of scenes.values()) {
    if (!reached.has(scene.id)) {
      compilation.diagnostics.warning('unreachable-scene', scene.file, 0, `Scene "${scene.id}" cannot be reached from the start scene`);
    }
  }
}

/** File name diagnostics about the game config are reported under. */
export const GAME_CONFIG_FILE = '(game config)';

/**
 * Compiles a game's scene files into a story and checks everything that can
 * be checked without measuring text: syntax, field types, scene targets,
 * assets, names read and set, reachability, and the number of choices a
 * scene can show at once. Glyph coverage and text fit are checked on the
 * returned `texts` by `check/text-check.ts`.
 */
export function compileStory(options: CompileOptions): CompileResult {
  const { config, files, slots } = options;
  const compilation = new Compilation(options);
  const scenes = new Map<string, Scene>();

  const names = files.list(config.scenesDir).filter((name) => name.endsWith('.md')).sort();
  if (names.length === 0) compilation.diagnostics.error('no-scenes', config.scenesDir, 0, 'The scenes folder has no .md files');
  for (const name of names) {
    const file = posix.join(config.scenesDir, name);
    const source = splitSceneFile(file, files.readText(file), compilation.diagnostics);
    if (source === null) continue;
    const scene = compilation.compileScene(source);
    const existing = scenes.get(scene.id);
    if (existing !== undefined) {
      compilation.diagnostics.error('duplicate-id', file, 1, `Scene id "${scene.id}" is already used by ${existing.file}`);
      continue;
    }
    scenes.set(scene.id, scene);
    const simultaneous = maxSimultaneousChoices(scene.choices);
    if (simultaneous > slots.choiceSlots) {
      compilation.diagnostics.error('too-many-choices', file, (source.choices[0] as SourceChoice).line, `Up to ${simultaneous} choices can be offered at once, the screen has ${slots.choiceSlots} choice buttons`);
    }
  }

  const defaultMusic = config.defaultMusic === null ? null : compilation.resolveAsset('music', config.defaultMusic, GAME_CONFIG_FILE, 0);
  compilation.texts.push({
    text: config.defaultEndingTitle,
    role: 'ui',
    slot: ENDING_TITLE_SLOT,
    paged: false,
    what: 'default ending title',
    line: 0,
    scene: null,
    file: GAME_CONFIG_FILE,
  });
  checkGraph(compilation, scenes, config, GAME_CONFIG_FILE);
  checkNames(compilation);

  const story: Story = {
    formatVersion: STORY_FORMAT_VERSION,
    title: config.title,
    start: config.start,
    restart: config.restart,
    defaultMusic,
    defaultEndingTitle: config.defaultEndingTitle,
    scenes: Object.fromEntries(scenes),
  };
  return {
    story: compilation.diagnostics.errorCount === 0 ? story : null,
    diagnostics: compilation.diagnostics.list(),
    texts: compilation.texts,
    assets: [...compilation.assets].sort(),
  };
}
