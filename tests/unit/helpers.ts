import { createCachedMeasurer, type MarkupContext, type Measurer, type Page, type TextStyle } from '../../src/text/index.ts';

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

/**
 * A measurer with known arithmetic: every grapheme is 10 wide, 12 in a bold
 * font, and each "AV" pair is kerned 2 tighter when measured together. Like a
 * browser, it gives the zero-width non-joiner no width and kerns across it.
 */
export function fakeMeasurer(): Measurer & { calls: number } {
  const state = { calls: 0 };
  const measurer = createCachedMeasurer((font, measured) => {
    state.calls++;
    const text = measured.replaceAll('\u200C', '');
    const unit = font.includes('700') ? 12 : 10;
    const count = [...graphemes.segment(text)].length;
    const kernedPairs = text.split('AV').length - 1;
    return count * unit - kernedPairs * 2;
  });
  return {
    width: measurer.width,
    get calls() {
      return state.calls;
    },
  };
}

export function lineTexts(page: Page): string[] {
  return page.lines.map((line) => line.glyphs.map((glyph) => glyph.char).join(''));
}
