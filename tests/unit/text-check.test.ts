import { describe, expect, it } from 'vitest';
import { checkFit, checkGlyphs } from '../../src/check/text-check.ts';
import type { StoryText } from '../../src/compiler/compile.ts';
import { coverageOf, readFontCoverage } from '../../src/compiler/node.ts';
import { THEMES } from '../../src/theme/themes.ts';
import type { Theme } from '../../src/theme/theme.ts';
import { GAME_LAYOUT } from '../../src/view/layout.ts';
import { fakeMeasurer } from './helpers.ts';

const coverage = coverageOf(THEMES, readFontCoverage(THEMES, 'public'));
const nes = THEMES.find((theme) => theme.id === 'nes') as Theme;

function text(value: string, overrides: Partial<StoryText> = {}): StoryText {
  return { text: value, role: 'story', slot: 'story', paged: true, what: 'block 2', line: 7, scene: 'cellar', file: 'scenes/cellar.md', ...overrides };
}

describe('checkGlyphs', () => {
  it('passes text whose characters the theme fonts or their fallback have', () => {
    expect(checkGlyphs([text('Grüße — fertig ✓ ★')], THEMES, coverage)).toEqual([]);
  });

  it('reports a character in no font of a theme, once per theme, with scene, block, theme and character', () => {
    const problems = checkGlyphs([text('Go 日 there')], THEMES, coverage);
    expect(problems).toHaveLength(THEMES.length);
    const forNes = problems.find((problem) => problem.message.includes('theme "nes"'));
    expect(forNes).toEqual({
      severity: 'error',
      code: 'missing-glyph',
      file: 'scenes/cellar.md',
      line: 7,
      message: 'scene "cellar", block 2, theme "nes": character "日" (U+65E5) is in none of the theme\'s fonts for story text (Press Start 2P, Noto Sans Symbols 2)',
    });
  });

  it('checks ui text against the ui font', () => {
    const [problem] = checkGlyphs([text('日', { role: 'ui', slot: 'choice', what: 'choice 1' })], [nes], coverage);
    expect(problem?.message).toMatch(/scene "cellar", choice 1, theme "nes": character "日" \(U\+65E5\) .* for ui text/);
  });

  it('reports markup a theme cannot resolve', () => {
    const [problem] = checkGlyphs([text('{color=nosuchcolour}x{/color}')], [nes], coverage);
    expect(problem).toMatchObject({ code: 'markup', severity: 'error', file: 'scenes/cellar.md', line: 7 });
    expect(problem?.message).toMatch(/^scene "cellar", block 2, theme "nes": /);
  });

  it('names engine texts without a scene', () => {
    const [problem] = checkGlyphs([text('日', { scene: null, what: 'back button', file: '(engine)', line: 0 })], [nes], coverage);
    expect(problem?.message).toMatch(/^back button, theme "nes"/);
  });
});

describe('checkFit', () => {
  // Every glyph is as wide as the font size number in "400 10px": the fake measurer gives 10 per grapheme.
  const measurer = fakeMeasurer();
  const choiceWidth = (orientation: 'landscape' | 'portrait'): number => {
    const slot = GAME_LAYOUT[orientation].choices[0] as (typeof GAME_LAYOUT)['landscape']['choices'][number];
    return (slot.width - 2 * slot.paddingX) * slot.lines;
  };
  const label = (glyphs: number): StoryText => text('x'.repeat(glyphs), { role: 'ui', slot: 'choice', paged: false, what: 'choice 3', line: 12 });

  it('passes a label that fits its slot in both orientations', () => {
    expect(checkFit([label(20)], nes, coverage, measurer)).toEqual([]);
  });

  it('reports a label that needs more lines than its slot has, per orientation', () => {
    const tooLong = Math.floor(Math.max(choiceWidth('landscape'), choiceWidth('portrait')) / 10) + 1;
    const problems = checkFit([label(tooLong)], nes, coverage, measurer);
    expect(problems.map((problem) => problem.code)).toEqual(['text-overflow', 'text-overflow']);
    expect(problems[0]).toMatchObject({ severity: 'error', file: 'scenes/cellar.md', line: 12 });
    expect(problems[0]?.message).toMatch(/^scene "cellar", choice 3, theme "nes", landscape: "x+…" needs 2 lines, the choice slot holds 1$/);
    expect(problems[1]?.message).toMatch(/theme "nes", portrait: .* needs 3 lines, the choice slot holds 2$/);
  });

  it('reports only the orientation in which the text does not fit', () => {
    const landscapeOnly = Math.floor(choiceWidth('landscape') / 10) + 1;
    expect(landscapeOnly * 10).toBeLessThanOrEqual(choiceWidth('portrait'));
    const problems = checkFit([label(landscapeOnly)], nes, coverage, measurer);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toMatch(/landscape/);
  });

  it('lets story text run over several pages', () => {
    expect(checkFit([text('word '.repeat(2000))], nes, coverage, measurer)).toEqual([]);
  });

  it('skips texts without a slot and texts the glyph check rejects', () => {
    expect(checkFit([text('x'.repeat(5000), { slot: null, paged: false }), label(1), text('日'.repeat(5000), { slot: 'choice', paged: false })], nes, coverage, measurer)).toEqual([]);
  });

  it('refuses a slot the game screen does not have', () => {
    expect(() => checkFit([text('x', { slot: 'sidebar' })], nes, coverage, measurer)).toThrow(/No slot named "sidebar"/);
  });
});

describe('stress texts of the browser audit', () => {
  it('use only characters every theme can draw', async () => {
    const { STRESS_TEXTS } = await import('../support/stress.ts');
    const problems = checkGlyphs(STRESS_TEXTS.map((value, i) => text(value, { what: `stress text ${i}` })), THEMES, coverage);
    expect(problems.map((problem) => problem.message)).toEqual([]);
  });

  it('text in a script no bundled font covers is refused', () => {
    const problems = checkGlyphs([text('吾輩は猫である。'), text('Emoji 😀')], [nes], coverage);
    expect(problems.map((problem) => problem.code)).toEqual(['missing-glyph', 'missing-glyph']);
  });
});
