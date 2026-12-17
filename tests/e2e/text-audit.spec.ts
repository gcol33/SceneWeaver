import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import fixture from '../../fixtures/andi-blocks.json' with { type: 'json' };
import { auditInPage, type AuditRequest } from './audit.ts';
import { FRAME_MS, THEME_IDS, WINDOW_SIZES } from './matrix.ts';

const BLOCK_COUNT = fixture.scenes.reduce((sum, scene) => sum + scene.blocks.length, 0);
const REPORT_DIR = join('test-results', 'audit');

/**
 * Text that stresses the layout rules the Andi corpus barely touches: words
 * wider than the box, break opportunities without spaces, wide and combined
 * graphemes, kerning pairs, style changes inside a word, pauses and holds.
 */
const STRESS_TEXTS = [
  'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(4),
  `Short ${'W'.repeat(120)} tail and more words after the long one to fill a second line of text.`,
  'A well-known state-of-the-art word-by-word hyphen-ation test-case that-keeps-going-and-going-and-going across the line—with em dashes—and/or slashes/everywhere, twice over to wrap again and again.',
  '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。「吾輩はここで始めて人間というものを見た。」',
  'Emoji 😀😃😄 family 👨‍👩‍👧‍👦 flags 🇦🇹🇯🇵 skin 👍🏽 heart ❤️ keycap 1️⃣ mixed in😀with😀words and a run 😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀 end.',
  'AVATAR WAVE To. Ty, V. A. "LT" Yo. P. AWAY TAXI fi fl ffi VAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVA.',
  'Styles in**side** a w*or*d, {color=#ff00ff}coloured{/color} text, a {k=item}keyword{/k}, **bold words that wrap over the end of the line and carry on to the next one**, and *italic words that do the same thing over a line end*.',
  'A pause{w=0.2} then a hold{w} then {cps=200}fast text that races ahead{/cps} and {cps=15}slow text{/cps}.',
  'Tschüß, Käsekrainer, Ökologie, cafe\u0301, nai\u0308ve, 10\u00A0km, zero\u200Bwidth\u200Bspace\u200Bbreaks\u200Bin\u200Ba\u200Bvery\u200Blong\u200Bcompound\u200Bthat\u200Bhas\u200Bno\u200Bother\u200Bopportunities\u200Bat\u200Ball.',
  'First paragraph.\nSecond paragraph after a forced break.\n\nThird after a blank line.',
];

for (const theme of THEME_IDS) {
  for (const { width, height } of WINDOW_SIZES) {
    test.describe(`${theme} at ${width}x${height}`, () => {
      test.use({ viewport: { width, height } });

      test.beforeEach(async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`/?theme=${theme}`);
        await page.waitForFunction(() => window.sceneweaver !== undefined);
        expect(errors).toEqual([]);
      });

      test('every Andi text block keeps its layout through the reveal', async ({ page }) => {
        const request: AuditRequest = { texts: 'blocks', frameMs: FRAME_MS };
        const report = await page.evaluate(auditInPage, request);
        mkdirSync(REPORT_DIR, { recursive: true });
        writeFileSync(
          join(REPORT_DIR, `${theme}-${width}x${height}.json`),
          JSON.stringify({ theme, width, height, ...report }, null, 1),
        );
        expect(report.failures).toEqual([]);
        expect(report.blocks).toBe(BLOCK_COUNT);
        expect(report.frames).toBeGreaterThan(report.glyphs);
      });

      test('stress texts keep their layout through the reveal', async ({ page }) => {
        const request: AuditRequest = { texts: STRESS_TEXTS, frameMs: FRAME_MS };
        const report = await page.evaluate(auditInPage, request);
        expect(report.failures).toEqual([]);
        expect(report.blocks).toBe(STRESS_TEXTS.length);
      });
    });
  }
}
