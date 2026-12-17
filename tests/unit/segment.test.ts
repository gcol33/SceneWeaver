import { describe, expect, it } from 'vitest';
import { canBreakBetween, parseMarkup, segmentTokens, type Atom } from '../../src/text/index.ts';
import { CONTEXT } from './helpers.ts';

function atoms(source: string): Atom[] {
  return segmentTokens(parseMarkup(source, CONTEXT));
}

/** Atoms as a string: glyphs as themselves, `|` before a glyph that allows a break, `␣` space, `⏎` break. */
function shape(source: string): string {
  return atoms(source)
    .map((atom) => (atom.kind === 'space' ? '␣' : atom.kind === 'break' ? '⏎' : (atom.breakBefore ? '|' : '') + atom.char))
    .join('');
}

describe('segmentTokens', () => {
  it('collapses whitespace runs and trims the ends', () => {
    expect(shape('  one \t two   three  ')).toBe('one␣two␣three');
  });

  it('collapses whitespace across style boundaries', () => {
    expect(shape('a{color=red}  b {/color} c')).toBe('a␣b␣c');
  });

  it('drops spaces around forced breaks and breaks at the ends', () => {
    expect(shape('\n one \n two \n')).toBe('one⏎two');
  });

  it('keeps blank lines between paragraphs', () => {
    expect(shape('one\n\ntwo')).toBe('one⏎⏎two');
  });

  it('keeps a non-breaking space as a glyph without a break opportunity', () => {
    expect(shape('10\u00A0km away')).toBe('10\u00A0km␣away');
  });

  it('keeps an emoji sequence, a flag and a combining mark as one glyph each', () => {
    const family = '👨‍👩‍👧';
    const flag = '🇦🇹';
    const combined = 'x\u0301';
    const glyphs = atoms(`${family}${flag}${combined}`).map((atom) => atom.char);
    expect(glyphs).toEqual([family, flag, combined]);
  });

  it('composes a letter and its combining mark into the one character fonts have a glyph for', () => {
    expect(atoms('u\u0308ber').map((atom) => atom.char)).toEqual(['\u00FC', 'b', 'e', 'r']);
  });

  it('allows a break after a hyphen that stands between letters or digits', () => {
    expect(shape('well-known -5 x-1 TI-84 a--b a-(b)')).toBe('well-|known␣-5␣x-|1␣TI-|84␣a--b␣a-(b)');
  });

  it('allows a break on either side of an em dash but not between two', () => {
    expect(shape('one—two——three')).toBe('one|—|two|——|three');
  });

  it('allows a break after a slash before a letter', () => {
    expect(shape('and/or 1/2')).toBe('and/|or␣1/2');
  });

  it('allows a break between ideographs but not before closing or after opening punctuation', () => {
    expect(shape('日本語「です」。')).toBe('日|本|語|「で|す」。');
  });

  it('allows a break around emoji but not before punctuation', () => {
    expect(shape('ok😀yes😀!')).toBe('ok|😀|yes|😀!');
  });

  it('turns a zero-width space into a break opportunity and nothing else', () => {
    expect(shape('super\u200Bcali')).toBe('super|cali');
  });

  it('moves pauses and holds onto the next atom', () => {
    const result = atoms('a{w=0.5}{w=0.25}b{w} c');
    expect(result.map((atom) => [atom.char, atom.delayMs, atom.hold])).toEqual([
      ['a', 0, false],
      ['b', 750, false],
      [' ', 0, true],
      ['c', 0, false],
    ]);
  });

  it('keeps the timing of a dropped trailing space', () => {
    const result = atoms('a{w} \nb');
    expect(result.map((atom) => [atom.kind, atom.hold])).toEqual([
      ['glyph', false],
      ['break', true],
      ['glyph', false],
    ]);
  });
});

describe('canBreakBetween', () => {
  it('never breaks inside a plain word or before sentence punctuation', () => {
    expect(canBreakBetween(null, 'a', 'b')).toBe(false);
    expect(canBreakBetween('a', 'b', '.')).toBe(false);
    expect(canBreakBetween(null, '"', 'H')).toBe(false);
  });
});
