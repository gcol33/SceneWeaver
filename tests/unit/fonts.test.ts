import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFontCoverage } from '../../src/font/coverage.ts';
import { FontFileError, rangesContain, readFontFile } from '../../src/font/font-file.ts';
import { assignFonts, MissingGlyphError, parseMarkup, prepareText, segmentTokens } from '../../src/text/index.ts';
import { THEMES } from '../../src/theme/themes.ts';
import { readFontCoverage } from '../../src/compiler/node.ts';
import { CONTEXT } from './helpers.ts';

const cp = (char: string): number => char.codePointAt(0) as number;

describe('readFontFile', () => {
  const pixel = readFontFile(readFileSync('public/fonts/PressStart2P-Regular.ttf'));
  const symbols = readFontFile(readFileSync('public/fonts/NotoSansSymbols2-Regular.ttf'));

  it('reads which characters a font file has from its character map', () => {
    for (const char of 'Az09 .,!?—üäÖ') expect(rangesContain(pixel.ranges, cp(char)), char).toBe(true);
    for (const char of '✓⚠日😀') expect(rangesContain(pixel.ranges, cp(char)), char).toBe(false);
    expect(rangesContain(symbols.ranges, cp('✓'))).toBe(true);
    expect(rangesContain(symbols.ranges, cp('→'))).toBe(false);
  });

  it('reads characters beyond the basic plane from a format 12 map', () => {
    expect(rangesContain(symbols.ranges, 0x1f780)).toBe(true);
  });

  it('gives ranges as sorted, disjoint start and end pairs', () => {
    for (const { ranges } of [pixel, symbols]) {
      expect(ranges.length % 2).toBe(0);
      for (let i = 0; i < ranges.length; i += 2) {
        expect(ranges[i] as number).toBeLessThanOrEqual(ranges[i + 1] as number);
        if (i > 0) expect(ranges[i] as number).toBeGreaterThan((ranges[i - 1] as number) + 1);
      }
    }
  });

  it('reads the vertical metrics', () => {
    expect(pixel.unitsPerEm).toBeGreaterThan(0);
    expect(pixel.ascender).toBeGreaterThan(0);
    expect(pixel.descender).toBeGreaterThanOrEqual(0);
  });

  it('refuses bytes that are not a font, and a font cut short', () => {
    expect(() => readFontFile(new TextEncoder().encode('wOFF and then some bytes'))).toThrow(FontFileError);
    expect(() => readFontFile(new Uint8Array(0))).toThrow(FontFileError);
    expect(() => readFontFile(readFileSync('public/fonts/PressStart2P-Regular.ttf').subarray(0, 200))).toThrow(FontFileError);
  });

  it('every font file the themes declare can be read', () => {
    const data = readFontCoverage(THEMES, 'public');
    expect(Object.keys(data).sort()).toEqual([...new Set(THEMES.flatMap((theme) => theme.fonts.map((font) => font.url)))].sort());
  });
});

describe('rangesContain', () => {
  it('finds code points by binary search over the pairs', () => {
    const ranges = [10, 20, 30, 30, 40, 50];
    for (const inside of [10, 15, 20, 30, 40, 50]) expect(rangesContain(ranges, inside)).toBe(true);
    for (const outside of [9, 21, 29, 31, 39, 51]) expect(rangesContain(ranges, outside)).toBe(false);
    expect(rangesContain([], 1)).toBe(false);
  });
});

describe('createFontCoverage', () => {
  const faces = [
    { family: 'A', url: 'a-regular' },
    { family: 'A', url: 'a-bold' },
    { family: 'B', url: 'b' },
  ];
  const coverage = createFontCoverage(faces, { 'a-regular': [65, 90], 'a-bold': [65, 80], b: [0x2713, 0x2713] });

  it('a family covers a character only when all its faces do', () => {
    expect(coverage.covers('A', 70)).toBe(true);
    expect(coverage.covers('A', 85)).toBe(false);
    expect(coverage.covers('B', 0x2713)).toBe(true);
  });

  it('refuses a family no theme declares and a file without data', () => {
    expect(() => coverage.covers('Arial', 65)).toThrow(/not declared/);
    expect(() => createFontCoverage(faces, {})).toThrow(/No coverage data/);
  });
});

describe('assignFonts', () => {
  const coverage = { covers: (family: string, codePoint: number) => (family === 'Test' ? codePoint < 0x80 : family === 'Symbols' ? codePoint === 0x2713 : false) };
  const atomsOf = (source: string, fallback: readonly string[]) => assignFonts(segmentTokens(parseMarkup(source, CONTEXT)), fallback, coverage);
  const families = (source: string, fallback: readonly string[]): string[] =>
    atomsOf(source, fallback).flatMap((atom) => (atom.kind === 'break' ? [] : [atom.style.family]));

  it('keeps the style family for characters it has and takes the first fallback that has the rest', () => {
    expect(families('a ✓', ['Other', 'Symbols'])).toEqual(['Test', 'Test', 'Symbols']);
  });

  it('changes nothing but the family, and shares one style among the glyphs it restyles', () => {
    const glyphs = atomsOf('**✓✓**', ['Symbols']).filter((atom) => atom.kind === 'glyph');
    expect(glyphs[0]?.style).toMatchObject({ family: 'Symbols', weight: 700, sizePx: 10 });
    expect(glyphs[0]?.style).toBe(glyphs[1]?.style);
  });

  it('fails on a character no font in the chain has, naming it and the fonts tried', () => {
    const attempt = (): unknown => atomsOf('ok →', ['Symbols']);
    expect(attempt).toThrow(MissingGlyphError);
    try {
      attempt();
    } catch (error) {
      expect(error).toMatchObject({ char: '→', codePoint: 0x2192, families: ['Test', 'Symbols'] });
      expect((error as Error).message).toBe('No font of "Test", "Symbols" has a glyph for "→" (U+2192)');
    }
  });

  it('needs every code point of a grapheme in one font', () => {
    expect(() => atomsOf('x\u0301', ['Symbols'])).toThrow(/U\+0301/);
  });

  it('asks no font for joiners and variation selectors', () => {
    expect(families('✓\uFE0F', ['Symbols'])).toEqual(['Symbols']);
  });

  it('is part of prepareText, so no text is laid out with an unchecked font', () => {
    expect(() => prepareText('日本', { ...CONTEXT, coverage })).toThrow(MissingGlyphError);
  });
});
