import { expect, test, type Page } from '@playwright/test';
import { auditInPage, type AuditRequest } from './audit.ts';
import { openGame } from './game.ts';
import { auditRequest, shapingTolerance } from './matrix.ts';

/**
 * The audit is only worth something if it fails on the bugs it exists for.
 * Each test breaks the page in one of those ways and expects the audit to say so.
 */
const TEXT = 'The quick brown fox jumps over the lazy dog, then turns around and does it once more for good measure.';
const request = (what: AuditRequest['what'] = [TEXT]): AuditRequest => auditRequest(what, test.info().project.name);

async function openDemo(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGame(page, { theme: '80s' });
}

/** Runs `sabotage` in the page on the tenth clock step of the audit. */
async function auditWithSabotage(page: Page, sabotage: () => void): Promise<string[]> {
  await page.evaluate(`window.__sabotage = ${sabotage.toString()}`);
  await page.evaluate(() => {
    let steps = 0;
    // Paused first, so only the audit's own steps are counted.
    window.sceneweaver?.clock.pause();
    window.sceneweaver?.clock.subscribe(() => {
      if (++steps === 10) (window as unknown as { __sabotage: () => void }).__sabotage();
    });
  });
  return (await page.evaluate(auditInPage, request())).failures;
}

test('passes on the untouched page', async ({ page }) => {
  await openDemo(page);
  expect((await page.evaluate(auditInPage, request())).failures).toEqual([]);
});

test('detects a visible glyph that moves during the reveal', async ({ page }) => {
  await openDemo(page);
  const failures = await auditWithSabotage(page, () => {
    const glyph = document.querySelector<HTMLElement>('[data-slot="story"] .sw-glyph');
    if (glyph !== null) glyph.style.left = '3px';
  });
  expect(failures.join('\n')).toMatch(/frame 10: glyph 0 moved/);
});

test('detects a glyph that jumps to the next line during the reveal', async ({ page }) => {
  await openDemo(page);
  const failures = await auditWithSabotage(page, () => {
    const firstLine = document.querySelector<HTMLElement>('[data-slot="story"] .sw-line');
    const glyph = firstLine?.lastElementChild;
    if (glyph instanceof HTMLElement) glyph.style.top = '64px';
  });
  expect(failures.join('\n')).toMatch(/frame 10: glyph \d+ moved/);
  expect(failures.join('\n')).toMatch(/line breaks of the fully revealed page differ from the first frame/);
});

test('detects a text box that changes size during the reveal', async ({ page }) => {
  await openDemo(page);
  const failures = await auditWithSabotage(page, () => {
    const slot = document.querySelector<HTMLElement>('[data-slot="story"]');
    if (slot !== null) slot.style.height = '400px';
  });
  expect(failures.join('\n')).toMatch(/slot changed size or position/);
});

test('detects a line pushed sideways during the reveal', async ({ page }) => {
  await openDemo(page);
  const failures = await auditWithSabotage(page, () => {
    const line = document.querySelector<HTMLElement>('[data-slot="story"] .sw-line');
    if (line !== null) line.style.left = '12px';
  });
  expect(failures.join('\n')).toMatch(/frame 10: glyph 0 moved/);
});

test('detects glyphs outside their box', async ({ page }) => {
  await openDemo(page);
  await page.addStyleTag({ content: '[data-slot="story"] .sw-slot-text { width: 600px !important; }' });
  const failures = (await page.evaluate(auditInPage, request())).failures;
  expect(failures.join('\n')).toMatch(/leaves text area/);
});

test('detects glyphs placed by a width that the browser does not draw', async ({ page, browserName }) => {
  test.skip(shapingTolerance(browserName) === null, 'The shaped word is not a reference in this browser');
  // Without the non-joiner the canvas measures "fi" in Press Start 2P as its
  // ligature, one cell wide, and every later letter of the word lands one cell left.
  await page.addInitScript(() => {
    const measureText = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function (text: string): TextMetrics {
      return measureText.call(this, text.replaceAll('\u200C', ''));
    };
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGame(page, { theme: 'nes' });
  const report = await page.evaluate(auditInPage, request(['The office filled up.']));
  expect(report.failures.join('\n')).toMatch(/"c" in "office": the engine puts it 84 after the word start, the browser's shaped word 112/);
});

test('detects text the browser draws wider than the engine measured', async ({ page }) => {
  await openDemo(page);
  await page.addStyleTag({ content: '.sw-glyph { letter-spacing: 0.5px !important; }' });
  const failures = (await page.evaluate(auditInPage, request())).failures;
  expect(failures.join('\n')).toMatch(/engine computed/);
});

test('detects a font that differs between measuring and drawing', async ({ page }) => {
  await openDemo(page);
  await page.addStyleTag({ content: '.sw-glyph { font-family: serif !important; }' });
  const failures = (await page.evaluate(auditInPage, request())).failures;
  expect(failures.join('\n')).toMatch(/engine computed/);
});

test('detects a glyph shown before its turn', async ({ page }) => {
  await openDemo(page);
  const failures = await auditWithSabotage(page, () => {
    const glyphs = document.querySelectorAll<HTMLElement>('[data-slot="story"] .sw-glyph');
    const last = glyphs[glyphs.length - 1];
    if (last !== undefined) last.style.visibility = 'visible';
  });
  expect(failures.join('\n')).toMatch(/is visible with \d+ revealed/);
});
