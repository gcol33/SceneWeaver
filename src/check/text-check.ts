import type { Diagnostic } from '../compiler/diagnostics.ts';
import type { StoryText } from '../compiler/compile.ts';
import { slotTextBox, type Orientation } from '../stage/geometry.ts';
import {
  layoutAtoms,
  MarkupError,
  MissingGlyphError,
  prepareText,
  type Atom,
  type FontCoverage,
  type Measurer,
} from '../text/index.ts';
import { markupContext, type Theme } from '../theme/theme.ts';
import { CHECKED_SLOTS, GAME_LAYOUT } from '../view/layout.ts';

function describe(text: StoryText): string {
  return text.scene === null ? text.what : `scene "${text.scene}", ${text.what}`;
}

function excerpt(text: string): string {
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

function codePointName(codePoint: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Turns one text into atoms under one theme, or reports why it cannot be:
 * markup the theme does not know, or a character none of its fonts has.
 */
function prepare(text: StoryText, theme: Theme, coverage: FontCoverage, problems: Diagnostic[]): Atom[] | null {
  try {
    return prepareText(text.text, markupContext(theme, theme[text.role], theme.colors.text, coverage));
  } catch (error) {
    if (error instanceof MissingGlyphError) {
      problems.push({
        severity: 'error',
        code: 'missing-glyph',
        file: text.file,
        line: text.line,
        message: `${describe(text)}, theme "${theme.id}": character "${error.char}" (${codePointName(error.codePoint)}) is in none of the theme's fonts for ${text.role} text (${error.families.join(', ')})`,
      });
    } else if (error instanceof MarkupError) {
      problems.push({
        severity: 'error',
        code: 'markup',
        file: text.file,
        line: text.line,
        message: `${describe(text)}, theme "${theme.id}": ${error.message}`,
      });
    } else {
      throw error;
    }
    return null;
  }
}

/**
 * Checks every text under every theme for markup the theme cannot resolve and
 * for characters no font of the theme contains. Needs no measurement, so it
 * runs wherever the compiler runs.
 */
export function checkGlyphs(texts: readonly StoryText[], themes: readonly Theme[], coverage: FontCoverage): Diagnostic[] {
  const problems: Diagnostic[] = [];
  for (const theme of themes) {
    for (const text of texts) prepare(text, theme, coverage, problems);
  }
  return problems;
}

/**
 * Checks that every text with a slot fits it under one theme in both
 * orientations: a text in a slot that does not page must need one page.
 * Needs a measurer for the theme's fonts, so it runs in a browser.
 * Texts that `checkGlyphs` rejects are skipped here.
 */
export function checkFit(texts: readonly StoryText[], theme: Theme, coverage: FontCoverage, measurer: Measurer): Diagnostic[] {
  const problems: Diagnostic[] = [];
  for (const text of texts) {
    if (text.slot === null) continue;
    const slotOf = CHECKED_SLOTS[text.slot];
    if (slotOf === undefined) throw new Error(`No slot named "${text.slot}" for ${describe(text)}`);
    const atoms = prepare(text, theme, coverage, []);
    if (atoms === null) continue;
    for (const orientation of Object.keys(GAME_LAYOUT) as Orientation[]) {
      const box = slotTextBox(slotOf(GAME_LAYOUT[orientation]));
      const pages = layoutAtoms(atoms, box, measurer);
      if (!text.paged && pages.length > 1) {
        const lines = pages.reduce((sum, page) => sum + page.lines.length, 0);
        problems.push({
          severity: 'error',
          code: 'text-overflow',
          file: text.file,
          line: text.line,
          message: `${describe(text)}, theme "${theme.id}", ${orientation}: "${excerpt(text.text)}" needs ${lines} lines, the ${text.slot} slot holds ${box.maxLines}`,
        });
      }
    }
  }
  return problems;
}
