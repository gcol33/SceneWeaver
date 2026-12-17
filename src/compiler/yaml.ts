/**
 * Parser for the YAML subset scene frontmatter is written in.
 *
 * Supported: block mappings, block sequences (also of mappings), plain and
 * quoted scalars, flow sequences of scalars (`[a, b]`), comments. Every node
 * keeps its line. Scalars stay text; the field schema decides whether one is a
 * number, a boolean or a name, so `threshold: 1` and `name: 1` need no quoting
 * rules.
 *
 * A quoted scalar runs from its opening quote to the last matching quote on
 * the line, so an apostrophe inside single quotes needs no doubling.
 *
 * Anchors and tags do not exist: `!flag` and `*text*` are plain text.
 * Multi-line scalars, flow mappings and tabs for indentation are errors with
 * their line.
 */

export interface YamlScalar {
  readonly kind: 'scalar';
  readonly text: string;
  readonly quoted: boolean;
  readonly line: number;
}

export interface YamlEntry {
  readonly key: string;
  readonly line: number;
  readonly value: YamlNode;
}

export interface YamlMap {
  readonly kind: 'map';
  readonly entries: readonly YamlEntry[];
  readonly line: number;
}

export interface YamlSeq {
  readonly kind: 'seq';
  readonly items: readonly YamlNode[];
  readonly line: number;
}

/** A key with nothing after it and no nested block. */
export interface YamlEmpty {
  readonly kind: 'empty';
  readonly line: number;
}

export type YamlNode = YamlScalar | YamlMap | YamlSeq | YamlEmpty;

export class YamlError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(message);
    this.name = 'YamlError';
    this.line = line;
  }
}

interface SourceLine {
  readonly indent: number;
  /** Content without indentation, trailing whitespace and comment-only lines removed. */
  readonly text: string;
  readonly line: number;
}

const KEY = /^([A-Za-z_][A-Za-z0-9_-]*):(?:\s+(.*))?$/;

function stripComment(text: string): string {
  if (text.startsWith('#')) return '';
  const at = text.search(/\s#/);
  return (at === -1 ? text : text.slice(0, at)).trimEnd();
}

function parseQuoted(text: string, line: number): YamlScalar {
  const quote = text[0] as string;
  const end = text.lastIndexOf(quote);
  if (end === 0) throw new YamlError(`Quoted text is not closed: ${text}`, line);
  if (stripComment(text.slice(end + 1).trimStart()) !== '') {
    throw new YamlError(`Unexpected text after the closing quote: ${text.slice(end + 1).trim()}`, line);
  }
  const inner = text.slice(1, end);
  const value =
    quote === "'"
      ? inner.replace(/''/g, "'")
      : inner.replace(/\\(.)/g, (_, escaped: string) => (escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped));
  return { kind: 'scalar', text: value, quoted: true, line };
}

function parseFlowSequence(text: string, line: number): YamlSeq {
  const body = stripComment(text);
  if (!body.endsWith(']')) throw new YamlError(`Flow sequence is not closed: ${text}`, line);
  const inner = body.slice(1, -1).trim();
  const items = inner === '' ? [] : inner.split(',').map((part) => parseScalar(part.trim(), line));
  return { kind: 'seq', items, line };
}

function parseScalar(text: string, line: number): YamlScalar {
  if (text.startsWith('"') || text.startsWith("'")) return parseQuoted(text, line);
  const plain = stripComment(text);
  if (/^[|>{]/.test(plain)) throw new YamlError(`Unsupported YAML syntax: ${plain}`, line);
  if (plain.includes(': ') || plain.endsWith(':')) {
    throw new YamlError(`Text with a colon must be quoted: ${plain}`, line);
  }
  return { kind: 'scalar', text: plain, quoted: false, line };
}

function parseInline(text: string, line: number): YamlNode {
  return text.startsWith('[') ? parseFlowSequence(text, line) : parseScalar(text, line);
}

class Parser {
  readonly #lines: SourceLine[];
  #at = 0;

  constructor(lines: SourceLine[]) {
    this.#lines = lines;
  }

  /** The first line no block has consumed, if any. */
  get leftover(): SourceLine | undefined {
    return this.#lines[this.#at];
  }

  #peek(): SourceLine | undefined {
    return this.#lines[this.#at];
  }

  /** Parses the block whose lines are indented exactly `indent`. */
  parseBlock(indent: number): YamlNode {
    const first = this.#peek() as SourceLine;
    return first.text.startsWith('- ') || first.text === '-' ? this.#parseSeq(indent) : this.#parseMap(indent);
  }

  #parseMap(indent: number): YamlMap {
    const entries: YamlEntry[] = [];
    const startLine = (this.#peek() as SourceLine).line;
    const seen = new Set<string>();
    for (let current = this.#peek(); current !== undefined && current.indent === indent; current = this.#peek()) {
      if (current.text.startsWith('- ')) throw new YamlError('A list item cannot follow a key at the same indentation', current.line);
      const match = KEY.exec(current.text);
      if (match === null) throw new YamlError(`Expected "key: value", got: ${current.text}`, current.line);
      const key = match[1] as string;
      if (seen.has(key)) throw new YamlError(`Key "${key}" is given twice`, current.line);
      seen.add(key);
      this.#at++;
      entries.push({ key, line: current.line, value: this.#parseValue(match[2] ?? '', current.line, indent) });
    }
    this.#expectDedent(indent);
    return { kind: 'map', entries, line: startLine };
  }

  /** The value of a key: inline text, or the more deeply indented block below it. */
  #parseValue(rest: string, line: number, indent: number): YamlNode {
    const inline = stripComment(rest.trim()) === '' ? '' : rest.trim();
    const next = this.#peek();
    const nested = next !== undefined && next.indent > indent;
    if (inline !== '') {
      if (nested) throw new YamlError('Unexpected indented line after a value', (next as SourceLine).line);
      return parseInline(inline, line);
    }
    return nested ? this.parseBlock((next as SourceLine).indent) : { kind: 'empty', line };
  }

  #parseSeq(indent: number): YamlSeq {
    const items: YamlNode[] = [];
    const startLine = (this.#peek() as SourceLine).line;
    for (let current = this.#peek(); current !== undefined && current.indent === indent; current = this.#peek()) {
      if (!current.text.startsWith('- ') && current.text !== '-') {
        throw new YamlError(`Expected a list item starting with "- ", got: ${current.text}`, current.line);
      }
      const rest = current.text.slice(1).trimStart();
      const itemIndent = indent + (current.text.length - rest.length);
      const quotedStart = rest.startsWith('"') || rest.startsWith("'");
      if (!quotedStart && KEY.test(rest)) {
        // "- key: value" opens a mapping whose further keys align with `key`.
        this.#lines[this.#at] = { indent: itemIndent, text: rest, line: current.line };
        items.push(this.#parseMap(itemIndent));
      } else {
        this.#at++;
        if (rest === '') throw new YamlError('Empty list item', current.line);
        const next = this.#peek();
        if (next !== undefined && next.indent > indent) throw new YamlError('Unexpected indented line after a list item', next.line);
        items.push(parseInline(rest, current.line));
      }
    }
    this.#expectDedent(indent);
    return { kind: 'seq', items, line: startLine };
  }

  #expectDedent(indent: number): void {
    const next = this.#peek();
    if (next !== undefined && next.indent > indent) {
      throw new YamlError('Line is indented further than the block it belongs to', next.line);
    }
  }
}

/**
 * Parses YAML source. `firstLine` is the line number of the first source line
 * in its file, so node lines point into the file.
 */
export function parseYaml(source: string, firstLine = 1): YamlNode {
  const lines: SourceLine[] = [];
  source.split('\n').forEach((raw, i) => {
    const line = firstLine + i;
    const withoutEnd = raw.replace(/\s+$/, '');
    const text = withoutEnd.trimStart();
    if (text === '' || text.startsWith('#')) return;
    const indentText = withoutEnd.slice(0, withoutEnd.length - text.length);
    if (indentText.includes('\t')) throw new YamlError('Tabs cannot be used for indentation', line);
    lines.push({ indent: indentText.length, text, line });
  });
  const first = lines[0];
  if (first === undefined) return { kind: 'map', entries: [], line: firstLine };
  if (first.indent !== 0) throw new YamlError('The first line must not be indented', first.line);
  const parser = new Parser(lines);
  const root = parser.parseBlock(0);
  const leftover = parser.leftover;
  if (leftover !== undefined) throw new YamlError('Line does not belong to any block', leftover.line);
  return root;
}
