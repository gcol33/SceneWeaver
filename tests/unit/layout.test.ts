import { describe, expect, it } from 'vitest';
import { TextOverflowError, layoutFixedText, layoutText, type Page } from '../../src/text/index.ts';
import { CONTEXT, fakeMeasurer, lineTexts } from './helpers.ts';

function layout(source: string, width: number, maxLines = 100): Page[] {
  return layoutText(source, CONTEXT, { width, lineHeight: 20, maxLines, align: 'start' }, fakeMeasurer());
}

function first(pages: Page[]): Page {
  return pages[0] as Page;
}

describe('layoutText', () => {
  it('places glyphs left to right at measured positions', () => {
    const page = first(layout('ab cd', 100));
    expect(page.lines).toHaveLength(1);
    expect(page.lines[0]?.glyphs.map((glyph) => [glyph.char, glyph.x, glyph.w, glyph.revealIndex])).toEqual([
      ['a', 0, 10, 0],
      ['b', 10, 10, 1],
      [' ', 20, 10, 2],
      ['c', 30, 10, 3],
      ['d', 40, 10, 4],
    ]);
    expect(page.lines[0]?.width).toBe(50);
  });

  it('wraps at spaces and drops the space at the line end', () => {
    const page = first(layout('aaa bbb ccc', 70));
    expect(lineTexts(page)).toEqual(['aaa bbb', 'ccc']);
    expect(page.lines.map((line) => line.y)).toEqual([0, 20]);
    expect(page.lines[1]?.glyphs[0]?.x).toBe(0);
  });

  it('fits a line that is exactly as wide as the box', () => {
    expect(lineTexts(first(layout('aaa bbb', 70)))).toEqual(['aaa bbb']);
    expect(lineTexts(first(layout('aaa bbb', 69)))).toEqual(['aaa', 'bbb']);
  });

  it('never lets a space hang into the next line or widen a line', () => {
    const page = first(layout('aaaa bbbb', 45));
    expect(lineTexts(page)).toEqual(['aaaa', 'bbbb']);
    expect(page.lines.map((line) => line.width)).toEqual([40, 40]);
  });

  it('cuts a word wider than the box between graphemes', () => {
    expect(lineTexts(first(layout('abcdefghij', 40)))).toEqual(['abcd', 'efgh', 'ij']);
  });

  it('moves a long word to a fresh line before cutting it', () => {
    expect(lineTexts(first(layout('ab cdefghi', 40)))).toEqual(['ab', 'cdef', 'ghi']);
  });

  it('places at least one grapheme per line in a box narrower than a glyph', () => {
    expect(lineTexts(first(layout('abc', 5)))).toEqual(['a', 'b', 'c']);
  });

  it('breaks after a hyphen when the whole word does not fit', () => {
    expect(lineTexts(first(layout('a well-known b', 70)))).toEqual(['a well-', 'known b']);
  });

  it('breaks between ideographs and keeps closing punctuation with its character', () => {
    expect(lineTexts(first(layout('日本語です。', 50)))).toEqual(['日本語で', 'す。']);
  });

  it('treats an emoji sequence as one glyph of one width', () => {
    const page = first(layout('a👨‍👩‍👧b', 100));
    expect(page.lines[0]?.glyphs.map((glyph) => [glyph.char, glyph.x])).toEqual([
      ['a', 0],
      ['👨‍👩‍👧', 10],
      ['b', 20],
    ]);
  });

  it('honours forced breaks and blank lines', () => {
    const page = first(layout('one\n\ntwo', 100));
    expect(lineTexts(page)).toEqual(['one', '', 'two']);
    expect(page.lines[2]?.y).toBe(40);
  });

  it('kerning between two glyphs moves the second of them; each glyph reports its advance', () => {
    const glyphs = first(layout('AVA', 100)).lines[0]?.glyphs ?? [];
    expect(glyphs.map((glyph) => [glyph.char, glyph.x, glyph.w])).toEqual([
      ['A', 0, 8],
      ['V', 8, 10],
      ['A', 18, 10],
    ]);
  });

  it('a line fits by its kerned advance', () => {
    expect(lineTexts(first(layout('xx AV', 48)))).toEqual(['xx AV']);
    expect(lineTexts(first(layout('xx AV', 47)))).toEqual(['xx', 'AV']);
  });

  it('keeps a kerned last glyph inside the box', () => {
    for (const width of [18, 19, 20, 28, 29, 30]) {
      for (const line of first(layout('AV AV AV', width)).lines) {
        const last = line.glyphs.at(-1);
        expect((last?.x ?? 0) + (last?.w ?? 0)).toBeLessThanOrEqual(width);
      }
    }
  });

  it('measures each style under its own font inside one word', () => {
    const glyphs = first(layout('a**b**c', 100)).lines[0]?.glyphs ?? [];
    expect(glyphs.map((glyph) => [glyph.char, glyph.x, glyph.w, glyph.style.weight])).toEqual([
      ['a', 0, 10, 400],
      ['b', 10, 12, 700],
      ['c', 22, 10, 400],
    ]);
  });

  it('paginates by line count and restarts positions and reveal order on each page', () => {
    const pages = layout('aa bb cc dd ee', 20, 2);
    expect(pages.map(lineTexts)).toEqual([['aa', 'bb'], ['cc', 'dd'], ['ee']]);
    expect(pages[1]?.lines.map((line) => line.y)).toEqual([0, 20]);
    expect(pages[1]?.lines[0]?.glyphs[0]?.revealIndex).toBe(0);
    expect(pages.map((page) => page.glyphCount)).toEqual([4, 4, 2]);
  });

  it('centres each line in the box when asked to', () => {
    const box = { width: 100, lineHeight: 20, maxLines: 4, align: 'center' as const };
    const page = first(layoutText('ab\nabcd', CONTEXT, box, fakeMeasurer()));
    expect(page.lines.map((line) => [line.x, line.width, line.glyphs[0]?.x])).toEqual([
      [40, 20, 40],
      [30, 40, 30],
    ]);
  });

  it('returns one empty page for empty text', () => {
    const pages = layout('   ', 100);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.lines).toEqual([]);
    expect(pages[0]?.glyphCount).toBe(0);
  });

  it('gives the same line breaks whatever is revealed, because reveal is not an input', () => {
    const a = layout('The quick brown fox jumps over the lazy dog', 120);
    const b = layout('The quick brown fox jumps over the lazy dog', 120);
    expect(a).toEqual(b);
  });

  it('measures each distinct string once', () => {
    const measurer = fakeMeasurer();
    const box = { width: 200, lineHeight: 20, maxLines: 4, align: 'start' as const };
    layoutText('spam spam spam spam spam spam', CONTEXT, box, measurer);
    const afterFirst = measurer.calls;
    layoutText('spam spam spam spam spam spam', CONTEXT, box, measurer);
    expect(afterFirst).toBe(2);
    expect(measurer.calls).toBe(afterFirst);
  });
});

describe('reveal timeline', () => {
  it('schedules one glyph per 1/cps, spaces included', () => {
    const page = first(layout('ab c', 100));
    expect(page.timeline.revealAt).toEqual([20, 40, 60, 80]);
    expect(page.timeline.holds).toEqual([]);
  });

  it('applies speed changes and timed pauses', () => {
    const page = first(layout('a{cps=10}b{/cps}{w=1}c', 100));
    expect(page.timeline.revealAt).toEqual([20, 120, 1140]);
  });

  it('keeps kerning across a speed change and a pause', () => {
    const page = first(layout('A{cps=10}{w=1}V{/cps}', 100));
    expect(page.lines[0]?.width).toBe(18);
    expect(page.timeline.revealAt).toEqual([20, 1120]);
  });

  it('records holds with the time at which the reveal stops', () => {
    const page = first(layout('ab{w}cd', 100));
    expect(page.timeline.holds).toEqual([{ index: 2, atMs: 40 }]);
  });

  it('moves the pause of a space dropped at a line end to the next glyph', () => {
    const page = first(layout('aaa{w=1} bbb', 30));
    expect(lineTexts(page)).toEqual(['aaa', 'bbb']);
    expect(page.timeline.revealAt).toEqual([20, 40, 60, 1080, 1100, 1120]);
  });
});

describe('layoutFixedText', () => {
  const box = { width: 50, lineHeight: 20, maxLines: 2, align: 'start' as const };

  it('returns the single page of text that fits', () => {
    expect(lineTexts(layoutFixedText('aaa bbb', CONTEXT, box, fakeMeasurer()))).toEqual(['aaa', 'bbb']);
  });

  it('fails for text that needs more lines than the slot has', () => {
    expect(() => layoutFixedText('aaa bbb ccc', CONTEXT, box, fakeMeasurer())).toThrow(TextOverflowError);
  });
});

describe('centred boxes', () => {
  it('centre the block of lines between top and bottom', () => {
    const box = { width: 100, lineHeight: 20, maxLines: 4, align: 'center' as const };
    const ys = (source: string): number[] => (layoutText(source, CONTEXT, box, fakeMeasurer())[0] as Page).lines.map((line) => line.y);
    expect(ys('one')).toEqual([30]);
    expect(ys('one\ntwo')).toEqual([20, 40]);
    expect(ys('a\nb\nc\nd')).toEqual([0, 20, 40, 60]);
  });

  it('boxes aligned to the start begin at the top', () => {
    const box = { width: 100, lineHeight: 20, maxLines: 4, align: 'start' as const };
    expect((layoutText('one', CONTEXT, box, fakeMeasurer())[0] as Page).lines.map((line) => line.y)).toEqual([0]);
  });
});

describe('widths reported as 32-bit floats', () => {
  it('a line that fills the box exactly fits although its measured parts sum to slightly more', () => {
    // 20.8 rounded up in the seventh digit, as a float width can be.
    const cell = 20.8000002;
    const measurer = fakeMeasurer(cell);
    const box = { width: 936, lineHeight: 20, maxLines: 4, align: 'start' as const };
    const text = `${'a'.repeat(41)} now`;
    expect(41 * cell + cell + 3 * cell).toBeGreaterThan(936);
    expect(lineTexts(layoutText(text, CONTEXT, box, measurer)[0] as Page)).toEqual([text]);
  });
});
