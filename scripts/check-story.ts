import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { andiGame } from '../games/andi.ts';
import { formatDiagnostic } from '../src/compiler/diagnostics.ts';
import { buildGame, coverageOf } from '../src/compiler/node.ts';
import { readFontFile } from '../src/font/font-file.ts';
import { FontBook } from '../src/text/measure.ts';
import { checkFit } from '../src/check/text-check.ts';
import { THEMES } from '../src/theme/themes.ts';

const build = buildGame(andiGame, THEMES, 'public');
const coverage = coverageOf(THEMES, build.fontCoverage);
const problems = THEMES.flatMap(theme => {
  const book = new FontBook();
  for (const source of theme.fonts) book.add(source, readFontFile(readFileSync(resolve('public', source.url))));
  return checkFit(build.texts, theme, coverage, book.measurer);
});
for (const diagnostic of [...build.diagnostics, ...problems]) console.log(formatDiagnostic(diagnostic));
console.log(build.texts.length, 'texts,', THEMES.length, 'themes,', problems.length, 'fit errors');
if (!build.story || problems.length) process.exitCode = 1;
