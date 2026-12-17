import type { ItemKind, Term } from '../story/types.ts';
import type { YamlEntry, YamlMap, YamlNode, YamlScalar } from './yaml.ts';

/** Kinds of asset a field can name; each has its own folder in the game. */
export type AssetKind = 'background' | 'sprite' | 'music' | 'sfx';

/** Namespaces of names that are written in one place and read in another. */
export type NameSpace = 'flag' | 'item' | 'skill' | 'cause';

/** `clear` removes a name: it neither provides it nor depends on it. */
export type NameMode = 'read' | 'write' | 'clear';

/** Which theme text role draws a text. */
export type TextRoleName = 'story' | 'ui';

/** A text the player will see, with where it is drawn. */
export interface TextUse {
  readonly text: string;
  readonly role: TextRoleName;
  /** Name of the slot that shows it; null when its module has no view yet. */
  readonly slot: string | null;
  /** The slot pages through long text; otherwise the text must fit one page. */
  readonly paged: boolean;
  /** What the text is, for messages: "block 2", "choice 1", "ending title". */
  readonly what: string;
  readonly line: number;
}

/** Everything a field decoder may report while decoding one scene. */
export interface DecodeContext {
  error(code: string, line: number, message: string): void;
  /** A scene id that must exist. `what` names the reference in messages. */
  sceneRef(id: string, what: string, line: number): void;
  /** Resolves an asset name to its path relative to the game root and records it. */
  asset(kind: AssetKind, name: string, line: number): string;
  nameUse(space: NameSpace, name: string, mode: NameMode, line: number): void;
  text(use: TextUse): void;
}

/** Decodes one YAML node into a typed value, reporting problems to the context. */
export interface Field<T> {
  decode(node: YamlNode, ctx: DecodeContext): T;
  /** Value used when the key is absent; `undefined` makes the key required. */
  readonly fallback?: T | undefined;
  readonly optional?: boolean;
}

export type Infer<F> = F extends Field<infer T> ? T : never;

/** The decoded value of a set of fields. */
export type InferFields<F> = { readonly [K in keyof F]: Infer<F[K]> };

function scalarOf(node: YamlNode, ctx: DecodeContext, expected: string): YamlScalar | null {
  if (node.kind === 'scalar') return node;
  ctx.error('wrong-type', node.line, `Expected ${expected}, got ${node.kind === 'empty' ? 'nothing' : `a ${node.kind === 'map' ? 'mapping' : 'list'}`}`);
  return null;
}

function parseTerm(raw: string): Term {
  const text = raw.trim();
  return text.startsWith('!') ? { name: text.slice(1).trim(), negated: true } : { name: text, negated: false };
}

function scalar<T>(expected: string, fallback: T, read: (node: YamlScalar, ctx: DecodeContext) => T): Field<T> {
  return {
    decode(node, ctx) {
      const found = scalarOf(node, ctx, expected);
      return found === null ? fallback : read(found, ctx);
    },
  };
}

export const f = {
  string(): Field<string> {
    return scalar('text', '', (node) => node.text);
  },

  /** A whole number, optionally with a lower bound. */
  int(options: { min?: number } = {}): Field<number> {
    return scalar('a whole number', 0, (node, ctx) => {
      const value = Number(node.text);
      if (!/^-?\d+$/.test(node.text) || (options.min !== undefined && value < options.min)) {
        const bound = options.min === undefined ? '' : ` of at least ${options.min}`;
        ctx.error('wrong-type', node.line, `Expected a whole number${bound}, got "${node.text}"`);
        return options.min ?? 0;
      }
      return value;
    });
  },

  number(options: { min?: number } = {}): Field<number> {
    return scalar('a number', 0, (node, ctx) => {
      const value = Number(node.text);
      if (node.text.trim() === '' || !Number.isFinite(value) || (options.min !== undefined && value < options.min)) {
        const bound = options.min === undefined ? '' : ` of at least ${options.min}`;
        ctx.error('wrong-type', node.line, `Expected a number${bound}, got "${node.text}"`);
        return options.min ?? 0;
      }
      return value;
    });
  },

  boolean(): Field<boolean> {
    return scalar('true or false', false, (node, ctx) => {
      if (node.text !== 'true' && node.text !== 'false') {
        ctx.error('wrong-type', node.line, `Expected true or false, got "${node.text}"`);
      }
      return node.text === 'true';
    });
  },

  enumOf<const V extends string>(values: readonly V[]): Field<V> {
    return scalar(`one of ${values.join(', ')}`, values[0] as V, (node, ctx) => {
      if (!(values as readonly string[]).includes(node.text)) {
        ctx.error('wrong-type', node.line, `Expected one of ${values.join(', ')}, got "${node.text}"`);
        return values[0] as V;
      }
      return node.text as V;
    });
  },

  /** A dice name such as `d20`; decodes to the number of sides. */
  dice(): Field<number> {
    return scalar('a dice such as d20', 2, (node, ctx) => {
      const match = /^d(\d+)$/.exec(node.text);
      const sides = match === null ? 0 : Number(match[1]);
      if (sides < 2) {
        ctx.error('wrong-type', node.line, `Expected a dice such as d6 or d20, got "${node.text}"`);
        return 2;
      }
      return sides;
    });
  },

  /** The id of a scene; the compiler checks that it exists. */
  scene(what: string): Field<string> {
    return scalar('a scene id', '', (node, ctx) => {
      ctx.sceneRef(node.text, what, node.line);
      return node.text;
    });
  },

  /** A file in the game's folder for this kind of asset; decodes to its path from the game root. */
  asset(kind: AssetKind): Field<string> {
    return scalar('a file name', '', (node, ctx) => ctx.asset(kind, node.text, node.line));
  },

  /** A name in one of the tracked namespaces, written or read here. */
  name(space: NameSpace, mode: NameMode): Field<string> {
    return scalar(`a ${space} name`, '', (node, ctx) => {
      ctx.nameUse(space, node.text, mode, node.line);
      return node.text;
    });
  },

  /** Several names on one comma-separated line. */
  names(space: NameSpace, mode: NameMode): Field<string[]> {
    return scalar(`${space} names`, [], (node, ctx) => {
      const names = node.text.split(',').map((part) => part.trim());
      if (names.includes('')) ctx.error('wrong-type', node.line, `Empty ${space} name in "${node.text}"`);
      for (const name of names) ctx.nameUse(space, name, mode, node.line);
      return names.filter((name) => name !== '');
    });
  },

  /**
   * A list of names that must be present, or absent when written `!name`.
   * Accepts a list or one comma-separated line.
   */
  terms(space: NameSpace): Field<Term[]> {
    return {
      decode(node, ctx) {
        const scalars: YamlScalar[] = [];
        if (node.kind === 'seq') {
          for (const item of node.items) {
            const found = scalarOf(item, ctx, `a ${space} name`);
            if (found !== null) scalars.push(found);
          }
        } else {
          const found = scalarOf(node, ctx, `${space} names`);
          if (found !== null) scalars.push(found);
        }
        const terms: Term[] = [];
        for (const item of scalars) {
          for (const part of item.quoted ? [item.text] : item.text.split(',')) {
            const term = parseTerm(part);
            if (term.name === '') {
              ctx.error('wrong-type', item.line, `Empty ${space} name in "${item.text}"`);
              continue;
            }
            ctx.nameUse(space, term.name, 'read', item.line);
            terms.push(term);
          }
        }
        return terms;
      },
    };
  },

  /** Text the player will see. `slot` null: no view shows it yet, only its characters are checked. */
  text(role: TextRoleName, slot: string | null, what: string): Field<string> {
    return scalar('text', '', (node, ctx) => {
      ctx.text({ text: node.text, role, slot, paged: false, what, line: node.line });
      return node.text;
    });
  },

  list<T>(of: Field<T>): Field<T[]> {
    return {
      decode(node, ctx) {
        if (node.kind !== 'seq') {
          ctx.error('wrong-type', node.line, `Expected a list, got ${node.kind === 'empty' ? 'nothing' : node.kind === 'map' ? 'a mapping' : `"${node.text}"`}`);
          return [];
        }
        return node.items.map((item) => of.decode(item, ctx));
      },
    };
  },

  /**
   * A mapping with a fixed set of keys. Unknown keys are errors.
   * `shorthand` names the key a bare scalar stands for: `- Coffee` is
   * `- name: Coffee` when shorthand is `name`.
   */
  object<const F extends Record<string, Field<unknown>>>(
    fields: F,
    options: { shorthand?: keyof F & string } = {},
  ): Field<InferFields<F>> {
    type Out = InferFields<F>;
    return {
      decode(node, ctx) {
        let entries: readonly YamlEntry[];
        if (node.kind === 'map') {
          entries = node.entries;
        } else if (node.kind === 'scalar' && options.shorthand !== undefined) {
          entries = [{ key: options.shorthand, line: node.line, value: node }];
        } else {
          ctx.error('wrong-type', node.line, 'Expected a mapping of keys and values');
          entries = [];
        }
        return decodeEntries(entries, fields, node.line, ctx) as Out;
      },
    };
  },

  /** Makes a key optional; `fallback` is its value when absent. */
  optional<T, const D>(field: Field<T>, fallback: D): Field<T | D> {
    return { decode: field.decode, fallback, optional: true };
  },

  itemKind(): Field<ItemKind> {
    return f.enumOf(['key', 'consumable']);
  },
};

/**
 * Decodes mapping entries against a set of fields: unknown keys and missing
 * required keys are errors, absent optional keys take their fallback.
 */
export function decodeEntries(
  entries: readonly YamlEntry[],
  fields: Readonly<Record<string, Field<unknown>>>,
  line: number,
  ctx: DecodeContext,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const entry of entries) {
    const field = fields[entry.key];
    if (field === undefined) {
      ctx.error('unknown-field', entry.line, `Unknown field "${entry.key}". Known fields: ${Object.keys(fields).join(', ')}`);
      continue;
    }
    out[entry.key] = field.decode(entry.value, ctx);
  }
  for (const [key, field] of Object.entries(fields)) {
    if (key in out) continue;
    if (field.optional === true) out[key] = field.fallback;
    else ctx.error('missing-field', line, `Missing required field "${key}"`);
  }
  return out;
}

export function isMap(node: YamlNode): node is YamlMap {
  return node.kind === 'map';
}
