import { describe, expect, it } from 'vitest';
import { parseYaml, YamlError, type YamlNode } from '../../src/compiler/yaml.ts';

/** A YAML node as plain data: scalars as text, maps as objects, lists as arrays, empty as null. */
function plain(node: YamlNode): unknown {
  if (node.kind === 'scalar') return node.text;
  if (node.kind === 'empty') return null;
  if (node.kind === 'seq') return node.items.map(plain);
  return Object.fromEntries(node.entries.map((entry) => [entry.key, plain(entry.value)]));
}

function lineOfError(source: string): number {
  try {
    parseYaml(source, 2);
  } catch (error) {
    if (error instanceof YamlError) return error.line;
    throw error;
  }
  throw new Error('Source parsed without error');
}

describe('parseYaml', () => {
  it('reads keys, nested lists and nested mappings', () => {
    const source = ['id: start', 'bg: office.png', 'set_flags:', '  - a', '  - b', 'actions:', '  - type: goto', '    target: next', '    require_items:', '      - Lamp', '      - Key', '  - type: reset', 'empty:'].join('\n');
    expect(plain(parseYaml(source))).toEqual({
      id: 'start',
      bg: 'office.png',
      set_flags: ['a', 'b'],
      actions: [{ type: 'goto', target: 'next', require_items: ['Lamp', 'Key'] }, { type: 'reset' }],
      empty: null,
    });
  });

  it('keeps scalars as text and records whether they were quoted', () => {
    const root = parseYaml('a: 1\nb: "1"\nc: true');
    if (root.kind !== 'map') throw new Error('not a map');
    expect(root.entries.map((entry) => entry.value)).toMatchObject([
      { text: '1', quoted: false },
      { text: '1', quoted: true },
      { text: 'true', quoted: false },
    ]);
  });

  it('gives every node its line in the file', () => {
    const root = parseYaml('id: x\nlist:\n  - one\n  - name: two\n    count: 2', 2);
    if (root.kind !== 'map') throw new Error('not a map');
    const list = root.entries[1]?.value;
    if (list?.kind !== 'seq') throw new Error('not a list');
    expect(root.entries.map((entry) => entry.line)).toEqual([2, 3]);
    expect(list.items.map((item) => item.line)).toEqual([4, 5]);
    const second = list.items[1];
    if (second?.kind !== 'map') throw new Error('not a map');
    expect(second.entries.map((entry) => entry.line)).toEqual([5, 6]);
  });

  it('ignores comments and blank lines', () => {
    expect(plain(parseYaml('# head\nid: x # trailing\n\nlist:\n  # inside\n  - a # item\n'))).toEqual({ id: 'x', list: ['a'] });
  });

  it('reads quoted text with colons, hashes and quotes inside', () => {
    const source = ['a: "BAD ENDING: Dry # Party"', "b: 'it''s'", `c: '"Robin!" he says. "I'm here."'`, 'd: "say \\"hi\\"\\nbye"', 'e: "quoted" # comment'].join('\n');
    expect(plain(parseYaml(source))).toEqual({
      a: 'BAD ENDING: Dry # Party',
      b: "it's",
      c: `"Robin!" he says. "I'm here."`,
      d: 'say "hi"\nbye',
      e: 'quoted',
    });
  });

  it('treats ! and * at the start of a value as plain text', () => {
    expect(plain(parseYaml('requires: !met_franz\ntext: *loud*'))).toEqual({ requires: '!met_franz', text: '*loud*' });
  });

  it('reads flow sequences of scalars', () => {
    expect(plain(parseYaml('a: []\nb: [x, "y z", 3]'))).toEqual({ a: [], b: ['x', 'y z', '3'] });
  });

  it('reads a document that is a list', () => {
    expect(plain(parseYaml('- a\n- b: 1\n  c: 2'))).toEqual(['a', { b: '1', c: '2' }]);
  });

  it.each([
    ['a tab for indentation', 'a:\n\t- x', 3],
    ['a plain value with a colon', 'id: x\ntitle: BAD ENDING: oops', 3],
    ['a duplicate key', 'id: x\nid: y', 3],
    ['a line that is not key: value', 'id: x\njust text', 3],
    ['an unclosed quote', 'id: x\ntitle: "open', 3],
    ['text after a closing quote', 'title: "a" b', 2],
    ['a block scalar', 'id: x\ntext: |', 3],
    ['a flow mapping', 'pos: {x: 1}', 2],
    ['a line indented deeper than its block', 'a: 1\n    b: 2', 3],
    ['a list item among keys', 'a: 1\n- b', 3],
    ['an indented first line', '  a: 1', 2],
    ['an indented line after a list item', 'l:\n  - a\n      b', 4],
  ])('rejects %s with its line', (_, source, line) => {
    expect(lineOfError(source)).toBe(line);
  });
});
