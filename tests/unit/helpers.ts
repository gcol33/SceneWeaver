import { cachedShape, type MarkupContext, type Measurer, type Page, type TextStyle } from '../../src/text/index.ts';

export const BASE: TextStyle = Object.freeze({
  family: 'Test',
  sizePx: 10,
  weight: 400,
  italic: false,
  color: '#000000',
  keyword: null,
});

export const CONTEXT: MarkupContext = {
  base: BASE,
  bold: { weight: 700 },
  italic: { italic: true },
  palette: { red: '#ff0000' },
  keywords: { item: { color: '#00ff00', weight: 700 } },
  cps: 50,
  fallbackFamilies: [],
  coverage: { covers: () => true },
};

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function fakeMeasurer(cell = 10): Measurer & { calls: number } {
  let calls = 0;
  const measurer = cachedShape((style, text) => {
    calls++;
    return [...graphemes.segment(text)].map(({ segment: char, index }) => ({
      char, advance: (style.weight === 700 ? 12 : cell) - (text.startsWith('AV', index) ? 2 : 0),
      ink: [], scale: 1, baseline: 0,
    }));
  });
  return { ...measurer, get calls() { return calls; } };
}

export function lineTexts(page: Page): string[] {
  return page.lines.map((line) => line.glyphs.map((glyph) => glyph.char).join(''));
}
