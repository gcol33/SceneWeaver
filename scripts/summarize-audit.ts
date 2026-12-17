/**
 * Sums the per-cell reports the browser audit writes to test-results/audit.
 *
 * Usage: node scripts/summarize-audit.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface CellReport {
  browser: string;
  theme: string;
  width: number;
  height: number;
  blocks: number;
  pages: number;
  frames: number;
  glyphs: number;
  rectChecks: number;
  words: number;
  maxShapingDistance: number;
  failures: string[];
}

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'test-results', 'audit');
const cells = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as CellReport);

const KEYS = ['blocks', 'pages', 'frames', 'glyphs', 'rectChecks', 'words'] as const;

function row(label: string, of: readonly CellReport[]): string {
  const sums = KEYS.map((key) => of.reduce((sum, cell) => sum + cell[key], 0));
  const distance = Math.max(0, ...of.map((cell) => cell.maxShapingDistance));
  const failures = of.reduce((sum, cell) => sum + cell.failures.length, 0);
  return `| ${label} | ${sums.join(' | ')} | ${distance.toFixed(3)} | ${failures} |`;
}

console.log('| browser | theme | window | blocks | pages | frames | glyphs | glyph rects read | words shaped | largest shaping distance (px) | failures |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const cell of cells) console.log(row(`${cell.browser} | ${cell.theme} | ${cell.width}x${cell.height}`, [cell]));
for (const browser of new Set(cells.map((cell) => cell.browser))) {
  const of = cells.filter((cell) => cell.browser === browser);
  console.log(row(`${browser} | all | ${of.length} cells`, of));
}
