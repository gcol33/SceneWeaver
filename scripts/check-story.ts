import { andiGame } from '../games/andi.ts';
import { formatDiagnostic } from '../src/compiler/diagnostics.ts';
import { buildGame } from '../src/compiler/node.ts';
import { checkThemeFits } from '../src/check/node.ts';
import { THEMES } from '../src/theme/themes.ts';

const build = buildGame(andiGame, THEMES, 'public');
const problems = checkThemeFits(build.texts, THEMES, build.fontCoverage, 'public');
for (const diagnostic of [...build.diagnostics, ...problems]) console.log(formatDiagnostic(diagnostic));
console.log(build.texts.length, 'texts,', THEMES.length, 'themes,', problems.length, 'fit errors');
if (!build.story || problems.length) process.exitCode = 1;
