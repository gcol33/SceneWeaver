import { THEMES } from '../../src/theme/themes.ts';
import type { AuditRequest } from './audit.ts';

export const THEME_IDS = THEMES.map((theme) => theme.id);

export const WINDOW_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
] as const;

/**
 * Per theme, the largest accepted distance, in stage pixels, between a glyph
 * and its place in the word as the browser shapes it (see
 * `AuditRequest.shapingTolerance`).
 *
 * The engine sums canvas text widths and the browser rounds to its layout
 * grid, which is a small fraction of a pixel; a ligature or a kerning pair
 * applied to the wrong glyph is off by far more.
 *
 * Righteous, the font of the 70s theme, splits the kerning of a pair between
 * the advances of both glyphs. Canvas widths give only the sum, so the engine
 * puts all of it before the second glyph: that glyph sits up to 2.4 px left
 * of its shaped place at the story size.
 *
 * Playwright's WebKit lays page text out with whole-pixel advances while its
 * canvas reports fractions, so its shaped word is not a reference there.
 */
export function shapingTolerance(browser: string): AuditRequest['shapingTolerance'] {
  if (browser === 'webkit') return null;
  return Object.fromEntries(THEME_IDS.map((theme) => [theme, theme === '70s' ? 2.5 : 0.25]));
}

/** One animation frame at 60 Hz. */
export const FRAME_MS = 1000 / 60;

/** The audit request for `what`, at one step per frame, with the tolerances of a browser. */
export function auditRequest(what: AuditRequest['what'], browser: string): AuditRequest {
  return { what, frameMs: FRAME_MS, shapingTolerance: shapingTolerance(browser) };
}
