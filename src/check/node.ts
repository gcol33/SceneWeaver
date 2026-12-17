import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StoryText } from '../compiler/compile.ts';
import { coverageOf } from '../compiler/node.ts';
import type { FontCoverageData } from '../font/coverage.ts';
import { readFontFile } from '../font/font-file.ts';
import { FontBook } from '../text/measure.ts';
import type { Theme } from '../theme/theme.ts';
import { checkFit } from './text-check.ts';

/** Use the exact files the build serves to the stage. */
export function checkThemeFits(texts: readonly StoryText[], themes: readonly Theme[], fonts: FontCoverageData, publicDir: string) {
  const coverage = coverageOf(themes, fonts);
  return themes.flatMap(theme => {
    const book = new FontBook();
    for (const source of theme.fonts) book.add(source, readFontFile(readFileSync(resolve(publicDir, source.url))));
    return checkFit(texts, theme, coverage, book.measurer);
  });
}
