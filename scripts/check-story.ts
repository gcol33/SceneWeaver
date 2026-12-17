/**
 * Compiles the game and runs every check a build must pass: the compiler's
 * own, glyph coverage per theme, and text fit per theme as measured by real
 * browsers. Exits with 1 when there is any error.
 *
 * Usage: node scripts/check-story.ts [--browsers=chromium,firefox,webkit]
 */
import { chromium, firefox, webkit, type BrowserType } from '@playwright/test';
import { createServer } from 'vite';
import { andiGame } from '../games/andi.ts';
import { formatDiagnostic, type Diagnostic } from '../src/compiler/diagnostics.ts';
import { buildGame } from '../src/compiler/node.ts';
import { THEMES } from '../src/theme/themes.ts';

const BROWSERS: Readonly<Record<string, BrowserType>> = { chromium, firefox, webkit };

function requestedBrowsers(): string[] {
  const option = process.argv.find((arg) => arg.startsWith('--browsers='));
  const names = option === undefined ? ['chromium'] : option.slice('--browsers='.length).split(',');
  for (const name of names) {
    if (!(name in BROWSERS)) throw new Error(`Unknown browser "${name}". Known: ${Object.keys(BROWSERS).join(', ')}`);
  }
  return names;
}

/** Text fit problems of the game as each browser measures it, served by a Vite server that lives for the call. */
async function fitProblems(browsers: readonly string[]): Promise<Map<string, Diagnostic[]>> {
  const server = await createServer({ logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error('The check server has no address');
  const results = new Map<string, Diagnostic[]>();
  try {
    for (const name of browsers) {
      const browser = await (BROWSERS[name] as BrowserType).launch();
      try {
        const page = await browser.newPage();
        const failures: string[] = [];
        page.on('pageerror', (error) => failures.push(error.message));
        await page.goto(`${url}check.html`);
        await page.waitForFunction(() => window.sceneweaverFitCheck !== undefined, null, { timeout: 60_000 }).catch(() => {
          throw new Error(`The check page did not start in ${name}: ${failures.join('; ') || 'no page error'}`);
        });
        results.set(name, await page.evaluate(() => window.sceneweaverFitCheck as Promise<Diagnostic[]>));
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
  return results;
}

const build = buildGame(andiGame, THEMES, 'public');
for (const diagnostic of build.diagnostics) console.log(formatDiagnostic(diagnostic));
let errors = build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;
const warnings = build.diagnostics.length - errors;

if (build.story !== null) {
  const browsers = requestedBrowsers();
  for (const [browser, problems] of await fitProblems(browsers)) {
    for (const problem of problems) console.log(`${formatDiagnostic(problem)} (measured in ${browser})`);
    errors += problems.length;
    console.log(`${browser}: ${build.texts.length} texts under ${THEMES.length} themes, ${problems.length} do not fit`);
  }
}

console.log(`${Object.keys(build.story?.scenes ?? {}).length} scenes, ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors > 0 ? 1 : 0);
