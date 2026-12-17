/**
 * Compiles the game and prints every problem found without a browser.
 * Exits with 1 when there are errors.
 *
 * Usage: node scripts/compile-story.ts [--out story.json]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { andiGame } from '../games/andi.ts';
import { formatDiagnostic } from '../src/compiler/diagnostics.ts';
import { buildGame } from '../src/compiler/node.ts';
import { THEMES } from '../src/theme/themes.ts';

const here = dirname(fileURLToPath(import.meta.url));
const build = buildGame(andiGame, THEMES, join(here, '..', 'public'));
for (const diagnostic of build.diagnostics) console.log(formatDiagnostic(diagnostic));
const errors = build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;
console.log(`${Object.keys(build.story?.scenes ?? {}).length} scenes, ${build.texts.length} texts, ${build.assets.length} assets, ${errors} errors, ${build.diagnostics.length - errors} warnings`);
const outFlag = process.argv.indexOf('--out');
if (build.story !== null && outFlag !== -1) writeFileSync(process.argv[outFlag + 1] as string, `${JSON.stringify(build.story, null, 1)}\n`);
process.exit(errors > 0 ? 1 : 0);
