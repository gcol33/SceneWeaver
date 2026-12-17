import { fontCoverage } from 'virtual:sceneweaver/game';
import { texts } from 'virtual:sceneweaver/texts';
import type { Diagnostic } from '../compiler/diagnostics.ts';
import { createFontCoverage } from '../font/coverage.ts';
import { createCanvasMeasurer } from '../text/index.ts';
import { loadFonts } from '../theme/fonts.ts';
import { THEMES } from '../theme/themes.ts';
import { checkFit } from './text-check.ts';

declare global {
  interface Window {
    /** Resolves to the text fit problems of the game under every theme, measured by this browser. */
    sceneweaverFitCheck?: Promise<Diagnostic[]>;
  }
}

/**
 * The page of the build's text fit check: lays every text out under every
 * theme with this browser's own text measurement.
 */
async function run(): Promise<Diagnostic[]> {
  const coverage = createFontCoverage(THEMES.flatMap((theme) => theme.fonts), fontCoverage);
  const problems: Diagnostic[] = [];
  for (const theme of THEMES) {
    await loadFonts(theme.fonts);
    problems.push(...checkFit(texts, theme, coverage, createCanvasMeasurer()));
  }
  return problems;
}

window.sceneweaverFitCheck = run();
