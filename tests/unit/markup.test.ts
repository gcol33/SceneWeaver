import { describe, expect, it } from 'vitest';
import { MarkupError, parseMarkup, type Token } from '../../src/text/index.ts';
import { CONTEXT } from './helpers.ts';

function texts(tokens: Token[]): Array<[string, number, boolean, string]> {
  return tokens.flatMap((token) =>
    token.kind === 'text' ? [[token.text, token.style.weight, token.style.italic, token.style.color]] : [],
  );
}

describe('parseMarkup', () => {
  it('returns plain text as one token in the base style', () => {
    const tokens = parseMarkup('Hello there.', CONTEXT);
    expect(tokens).toEqual([{ kind: 'text', text: 'Hello there.', style: tokens[0]?.kind === 'text' ? tokens[0].style : null, cps: 50 }]);
    expect(texts(tokens)).toEqual([['Hello there.', 400, false, '#000000']]);
  });

  it('resolves bold, italic and both', () => {
    expect(texts(parseMarkup('a **b** *c* ***d***', CONTEXT))).toEqual([
      ['a ', 400, false, '#000000'],
      ['b', 700, false, '#000000'],
      [' ', 400, false, '#000000'],
      ['c', 400, true, '#000000'],
      [' ', 400, false, '#000000'],
      ['d', 700, true, '#000000'],
    ]);
  });

  it('shares one style object between runs of the same style', () => {
    const tokens = parseMarkup('a **b** c **d**', CONTEXT).filter((token) => token.kind === 'text');
    expect(tokens[0]?.style).toBe(tokens[2]?.style);
    expect(tokens[1]?.style).toBe(tokens[3]?.style);
  });

  it('keeps asterisks with whitespace on both sides as text', () => {
    expect(texts(parseMarkup('2 * 3 ** 4', CONTEXT))).toEqual([['2 * 3 ** 4', 400, false, '#000000']]);
  });

  it('resolves colours from the palette and from hex values', () => {
    expect(texts(parseMarkup('{color=red}a{/color}{color=#0af}b{/color}', CONTEXT))).toEqual([
      ['a', 400, false, '#ff0000'],
      ['b', 400, false, '#0af'],
    ]);
  });

  it('resolves keyword classes and records the class name', () => {
    const tokens = parseMarkup('the {k=item}key{/k}', CONTEXT);
    expect(texts(tokens)).toEqual([
      ['the ', 400, false, '#000000'],
      ['key', 700, false, '#00ff00'],
    ]);
    expect(tokens[1]?.kind === 'text' && tokens[1].style.keyword).toBe('item');
  });

  it('lets an explicit colour win over a keyword colour', () => {
    expect(texts(parseMarkup('{k=item}{color=red}x{/color}{/k}', CONTEXT))).toEqual([['x', 700, false, '#ff0000']]);
  });

  it('emits pauses, holds and speed changes', () => {
    expect(parseMarkup('a{w}b{w=0.5}{cps=10}c{/cps}d', CONTEXT).map((token) =>
      token.kind === 'text' ? `${token.text}@${token.cps}` : token.kind === 'pause' ? `pause ${token.seconds}` : token.kind,
    )).toEqual(['a@50', 'hold', 'b@50', 'pause 0.5', 'c@10', 'd@50']);
  });

  it('turns newlines into forced breaks', () => {
    expect(parseMarkup('a\nb', CONTEXT).map((token) => token.kind)).toEqual(['text', 'break', 'text']);
  });

  it('takes escaped characters literally', () => {
    expect(texts(parseMarkup('\\*a\\* \\{b\\} \\\\', CONTEXT))).toEqual([['*a* {b} \\', 400, false, '#000000']]);
  });

  it.each([
    ['**never closed', 'Bold is never closed'],
    ['*never closed', 'Italic is never closed'],
    ['{color=red}x', '{color} is never closed'],
    ['{k=item}x', '{k} is never closed'],
    ['{cps=5}x', '{cps} is never closed'],
    ['x{/color}', '{/color} without'],
    ['{shake}x', 'Unknown tag {shake}'],
    ['{color=mauve}x{/color}', 'Unknown colour "mauve"'],
    ['{k=spell}x{/k}', 'Unknown keyword class "spell"'],
    ['{cps=fast}x{/cps}', 'positive number'],
    ['{w=-1}', 'positive number'],
    ['open { brace', 'Unclosed {'],
    ['close } brace', '} without {'],
    ['trailing \\', 'Backslash at end'],
  ])('rejects %j', (source, message) => {
    expect(() => parseMarkup(source, CONTEXT)).toThrow(MarkupError);
    expect(() => parseMarkup(source, CONTEXT)).toThrow(message);
  });
});
