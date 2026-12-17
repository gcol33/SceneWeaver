/**
 * Sums the per-cell reports the browser audit writes to test-results/audit.
 *
 * Usage: node scripts/summarize-audit.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface CellReport {
  theme: string;
  width: number;
  height: number;
  blocks: number;
  pages: number;
  frames: number;
  glyphs: number;
  rectChecks: number;
  failures: string[];
}

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'test-results', 'audit');
const cells = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as CellReport);

const total = (key: 'blocks' | 'pages' | 'frames' | 'glyphs' | 'rectChecks'): number =>
  cells.reduce((sum, cell) => sum + cell[key], 0);

console.log('| theme | window | blocks | pages | frames | glyph rects read | failures |');
console.log('|---|---|---|---|---|---|---|');
for (const cell of cells) {
  console.log(
    `| ${cell.theme} | ${cell.width}x${cell.height} | ${cell.blocks} | ${cell.pages} | ${cell.frames} | ${cell.rectChecks} | ${cell.failures.length} |`,
  );
}
console.log(
  `| all | ${cells.length} cells | ${total('blocks')} | ${total('pages')} | ${total('frames')} | ${total('rectChecks')} | ${cells.reduce((sum, cell) => sum + cell.failures.length, 0)} |`,
);
