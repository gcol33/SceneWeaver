import { expect, test, type Page } from '@playwright/test';
import { auditInPage, type AuditRequest } from './audit.ts';
import { FRAME_MS } from './matrix.ts';

/**
 * The audit is only worth something if it fails on the bugs it exists for.
 * Each test breaks the page in one of those ways and expects the audit to say so.
 */
const REQUEST: AuditRequest = {
  texts: ['The quick brown fox jumps over the lazy dog, then turns around and does it once more for good measure.'],
  frameMs: FRAME_MS,
};

async function openDemo(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?theme=80s');
  await page.waitForFunction(() => window.sceneweaver !== undefined);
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
  return (await page.evaluate(auditInPage, REQUEST)).failures;
}

test('passes on the untouched page', async ({ page }) => {
  await openDemo(page);
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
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
  const failures = (await page.evaluate(auditInPage, REQUEST)).failures;
  expect(failures.join('\n')).toMatch(/leaves text area/);
});

test('detects text the browser draws wider than the engine measured', async ({ page }) => {
  await openDemo(page);
  await page.addStyleTag({ content: '.sw-glyph { letter-spacing: 0.5px !important; }' });
  const failures = (await page.evaluate(auditInPage, REQUEST)).failures;
  expect(failures.join('\n')).toMatch(/engine computed/);
});

test('detects a font that differs between measuring and drawing', async ({ page }) => {
  await openDemo(page);
  await page.addStyleTag({ content: '.sw-glyph { font-family: serif !important; }' });
  const failures = (await page.evaluate(auditInPage, REQUEST)).failures;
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
