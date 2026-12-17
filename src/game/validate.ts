import type { Story } from '../story/types.ts';
import { STATE_VERSION, type GameState } from './state.ts';

type Check = (value: unknown, path: string, problems: string[]) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text: Check = (value, path, problems) => {
  if (typeof value !== 'string') problems.push(`${path} must be text`);
};

const flag: Check = (value, path, problems) => {
  if (typeof value !== 'boolean') problems.push(`${path} must be true or false`);
};

function whole(min: number): Check {
  return (value, path, problems) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min) problems.push(`${path} must be a whole number of at least ${min}`);
  };
}

const duration: Check = (value, path, problems) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) problems.push(`${path} must be a duration of at least 0`);
};

function oneOf(values: readonly unknown[]): Check {
  return (value, path, problems) => {
    if (!values.includes(value)) problems.push(`${path} must be one of ${values.map((entry) => JSON.stringify(entry)).join(', ')}`);
  };
}

function nullable(check: Check): Check {
  return (value, path, problems) => {
    if (value !== null) check(value, path, problems);
  };
}

function listOf(check: Check): Check {
  return (value, path, problems) => {
    if (!Array.isArray(value)) problems.push(`${path} must be a list`);
    else value.forEach((entry, i) => check(entry, `${path}[${i}]`, problems));
  };
}

/** A list of distinct names in sorted order. */
const nameSet: Check = (value, path, problems) => {
  listOf(text)(value, path, problems);
  if (Array.isArray(value) && value.some((entry, i) => i > 0 && !(String(value[i - 1]) < String(entry)))) {
    problems.push(`${path} must be sorted without repeats`);
  }
};

function recordOf(check: Check): Check {
  return (value, path, problems) => {
    if (!isRecord(value)) problems.push(`${path} must be a mapping`);
    else for (const [key, entry] of Object.entries(value)) check(entry, `${path}.${key}`, problems);
  };
}

/** A mapping with exactly these keys. */
function shape(checks: Readonly<Record<string, Check>>): Check {
  return (value, path, problems) => {
    if (!isRecord(value)) {
      problems.push(`${path} must be a mapping`);
      return;
    }
    for (const [key, check] of Object.entries(checks)) {
      if (key in value) check(value[key], `${path}.${key}`, problems);
      else problems.push(`${path}.${key} is missing`);
    }
    for (const key of Object.keys(value)) if (!(key in checks)) problems.push(`${path}.${key} is not a known field`);
  };
}

const term = shape({ name: text, negated: flag });
const requirement = shape({ flags: listOf(term), items: listOf(term), skills: listOf(term) });

const effect: Check = (value, path, problems) => {
  const kinds: Readonly<Record<string, Check>> = {
    setFlag: shape({ kind: text, flag: text }),
    clearFlag: shape({ kind: text, flag: text }),
    setKeyFlag: shape({ kind: text, flag: text }),
    addItem: shape({ kind: text, item: text, itemKind: oneOf(['key', 'consumable']), count: whole(1) }),
    removeItem: shape({ kind: text, item: text }),
    addSkill: shape({ kind: text, skill: text }),
  };
  const check = isRecord(value) && typeof value.kind === 'string' ? kinds[value.kind] : undefined;
  if (check === undefined) problems.push(`${path} is not a known effect`);
  else check(value, path, problems);
};

function choice(story: Story): Check {
  return shape({
    label: text,
    target: sceneId(story),
    requires: requirement,
    effects: listOf(effect),
    sfx: nullable(text),
    annotations: recordOf(() => undefined),
  });
}

function sceneId(story: Story): Check {
  return (value, path, problems) => {
    if (typeof value !== 'string' || story.scenes[value] === undefined) problems.push(`${path} names a scene the story does not have: ${JSON.stringify(value)}`);
  };
}

const reveal = shape({ timeMs: duration, count: whole(0), holdsReleased: whole(0), held: flag });

const inventory = shape({ keyItems: nameSet, consumables: recordOf(whole(1)), skills: nameSet });

function run(story: Story): Check {
  const fields = shape({
    scene: sceneId(story),
    blocks: listOf(text),
    presented: nullable(listOf(choice(story))),
    block: whole(0),
    page: whole(0),
    reveal,
    blockWasRead: flag,
    idleMs: duration,
    phase: oneOf(['text', 'choices', 'ending', 'module']),
    nextAction: whole(0),
    pending: nullable(shape({ module: text, type: text })),
    flags: nameSet,
    keyFlags: nameSet,
    inventory,
    cause: nullable(text),
    rngSeed: whole(0),
    modules: recordOf(() => undefined),
  });
  return (value, path, problems) => {
    const before = problems.length;
    fields(value, path, problems);
    if (problems.length > before) return;
    const checked = value as GameState['run'];
    const scene = story.scenes[checked.scene];
    if (checked.phase === 'text' && checked.block >= checked.blocks.length) problems.push(`${path}.block ${checked.block} is past the ${checked.blocks.length} text blocks of the visit`);
    if ((checked.phase === 'module') !== (checked.pending !== null)) problems.push(`${path}.pending must be set exactly in phase "module"`);
    if (checked.phase === 'ending' && scene?.ending === null) problems.push(`${path}.phase is "ending" but scene "${checked.scene}" is not an ending`);
    if (scene !== undefined && checked.nextAction > scene.actions.length) problems.push(`${path}.nextAction is past the actions of scene "${checked.scene}"`);
  };
}

/**
 * Checks that a value is a game state this engine and this story can play.
 * Returns the problems found; an empty list means the state is valid.
 */
export function validateState(value: unknown, story: Story): string[] {
  const problems: string[] = [];
  shape({
    version: oneOf([STATE_VERSION]),
    run: run(story),
    history: listOf(run(story)),
    read: recordOf(oneOf([true])),
    settings: shape({ speed: oneOf(['normal', 'fast']), auto: flag, skip: flag }),
    sound: nullable(shape({ serial: whole(1), file: text })),
  })(value, 'state', problems);
  return problems;
}
