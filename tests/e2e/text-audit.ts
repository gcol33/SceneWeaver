import type { Story } from '../../src/story/types.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { STRESS_TEXTS } from '../support/stress.ts';
import { auditInPage } from './audit.ts';
import { openGame } from './game.ts';
import { THEME_IDS, WINDOW_SIZES, auditRequest } from './matrix.ts';

export function registerTextAudit(story: Story) {
  /** Every text block of the story: each block of each random variant, and each flavour text. */
  const BLOCK_COUNT = Object.values(story.scenes).reduce(
    (sum, scene) => sum + scene.variants.reduce((blocks, variant) => blocks + variant.length, 0) + scene.flavors.length,
    0,
  );
  const REPORT_DIR = join('test-results', 'audit');

  for (const theme of THEME_IDS) {
    for (const { width, height } of WINDOW_SIZES) {
      test.describe(`${theme} at ${width}x${height}`, () => {
        test.use({ viewport: { width, height } });

        test('every text block of the story keeps its layout through the reveal', async ({ page }, testInfo) => {
          await openGame(page, { theme });
          const request = auditRequest('story');
          const report = await page.evaluate(auditInPage, request);
          mkdirSync(REPORT_DIR, { recursive: true });
          writeFileSync(
            join(REPORT_DIR, `${testInfo.project.name}-${theme}-${width}x${height}.json`),
            JSON.stringify({ browser: testInfo.project.name, theme, width, height, ...report, auditedPages: undefined, scenes: undefined, end: undefined }, null, 1),
          );
          expect(report.failures).toEqual([]);
          expect(report.blocks).toBe(BLOCK_COUNT);
          expect(report.frames).toBeGreaterThan(report.glyphs);
        });

        test('stress texts keep their layout through the reveal', async ({ page }) => {
          await openGame(page, { theme });
          const request = auditRequest(STRESS_TEXTS);
          const report = await page.evaluate(auditInPage, request);
          expect(report.failures).toEqual([]);
          expect(report.blocks).toBe(STRESS_TEXTS.length);
        });
      });
    }
  }
}
