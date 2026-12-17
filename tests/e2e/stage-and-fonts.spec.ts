import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { auditInPage, type AuditRequest } from './audit.ts';
import { FRAME_MS } from './matrix.ts';

const TEXT = 'The quick brown fox jumps over the lazy dog, then turns around and does it once more for good measure.';
const REQUEST: AuditRequest = { texts: [TEXT], frameMs: FRAME_MS };

/** Holds every font request of the page until the returned function is called. */
async function holdFonts(page: Page): Promise<() => void> {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  await page.route('**/fonts/*', async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

/** Families of the font faces the page has finished loading. Runs inside the page. */
function loadedFamilies(): string[] {
  return [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replace(/"/g, ''));
}

async function waitForDemo(page: Page): Promise<void> {
  await page.waitForFunction(() => window.sceneweaver !== undefined);
}

test('no glyph is laid out before the theme fonts have loaded', async ({ page }) => {
  const release = await holdFonts(page);
  // A pending font request keeps the load event back, so only wait for the document.
  await page.goto('/?theme=80s', { waitUntil: 'commit' });
  await page.waitForSelector('.sw-stage', { state: 'attached' });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.sceneweaver === undefined)).toBe(true);
  expect(await page.locator('.sw-glyph').count()).toBe(0);
  release();
  await waitForDemo(page);
  expect(await page.evaluate(loadedFamilies)).toEqual(['Orbitron', 'Orbitron']);
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
});

test('a theme switch leaves the page untouched until the new fonts are loaded, then lays it out again', async ({ page }) => {
  await page.goto('/?theme=nes');
  await waitForDemo(page);
  const release = await holdFonts(page);
  const during = await page.evaluate(async (text) => {
    const { clock, demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    clock.pause();
    demo.showText(text);
    clock.step(500);
    const glyphsBefore = [...stage.element.querySelectorAll('.sw-glyph')];
    const revealBefore = demo.reveal.count;
    (window as unknown as { __switch: Promise<void> }).__switch = demo.setTheme('80s');
    await new Promise((done) => setTimeout(done, 300));
    clock.step(100);
    const glyphsNow = [...stage.element.querySelectorAll('.sw-glyph')];
    return {
      theme: stage.element.dataset.theme,
      sameNodes: glyphsNow.length === glyphsBefore.length && glyphsNow.every((node, i) => node === glyphsBefore[i]),
      revealBefore,
      revealNow: demo.reveal.count,
      families: [...document.fonts].map((face) => face.family.replace(/"/g, '')),
    };
  }, TEXT);
  expect(during.theme).toBe('nes');
  expect(during.sameNodes).toBe(true);
  expect(during.revealBefore).toBeGreaterThan(0);
  expect(during.revealNow).toBeGreaterThan(during.revealBefore);
  expect(during.families).toEqual(['Press Start 2P']);

  release();
  const after = await page.evaluate(async () => {
    await (window as unknown as { __switch: Promise<void> }).__switch;
    const { demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    const glyph = stage.element.querySelector<HTMLElement>('[data-slot="story"] .sw-glyph');
    return { theme: stage.element.dataset.theme, reveal: demo.reveal.count, font: glyph?.style.font ?? '' };
  });
  expect(after.theme).toBe('80s');
  expect(after.reveal).toBe(0);
  expect(after.font).toContain('Orbitron');
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
});

test('only the last of two overlapping theme switches is applied', async ({ page }) => {
  await page.goto('/?theme=nes');
  await waitForDemo(page);
  const theme = await page.evaluate(async () => {
    const { demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    await Promise.all([demo.setTheme('80s'), demo.setTheme('dos')]);
    return stage.element.dataset.theme;
  });
  expect(theme).toBe('dos');
});

test('a window resize changes the stage transform and nothing inside the stage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?theme=70s');
  await waitForDemo(page);
  const snapshot = (): Promise<{ transform: string; inside: string; reveal: number }> =>
    page.evaluate(() => {
      const { demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
      return { transform: stage.element.style.transform, inside: stage.element.innerHTML, reveal: demo.reveal.count };
    });
  await page.evaluate((text) => {
    const { clock, demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    clock.pause();
    demo.showText(text);
    clock.step(500);
    (window as unknown as { __firstGlyph: Element | null }).__firstGlyph = stage.element.querySelector('.sw-glyph');
  }, TEXT);
  const before = await snapshot();
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.waitForFunction((transform) => window.sceneweaver?.stage.element.style.transform !== transform, before.transform);
  const after = await snapshot();
  expect(after.transform).not.toBe(before.transform);
  expect(after.inside).toBe(before.inside);
  expect(after.reveal).toBe(before.reveal);
  expect(
    await page.evaluate(
      () => window.sceneweaver?.stage.element.querySelector('.sw-glyph') === (window as unknown as { __firstGlyph: Element | null }).__firstGlyph,
    ),
  ).toBe(true);
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
});

test('turning the window to portrait lays the text out for the portrait stage', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/?theme=dos');
  await waitForDemo(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => window.sceneweaver?.stage.element.dataset.orientation === 'portrait');
  const slotWidth = await page.evaluate(() => window.sceneweaver?.stage.element.querySelector<HTMLElement>('[data-slot="story"]')?.style.width);
  expect(slotWidth).toBe('1000px');
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
});

test('the built page runs when opened from disk', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(pathToFileURL(resolve('dist', 'index.html')).href);
  await waitForDemo(page);
  expect(errors).toEqual([]);
  expect((await page.evaluate(auditInPage, REQUEST)).failures).toEqual([]);
});

test('click and keyboard drive the reveal and the theme buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?theme=nes');
  await waitForDemo(page);
  const state = (): Promise<{ count: number; total: number; page: number; block: number; theme: string | undefined }> =>
    page.evaluate(() => {
      const { demo, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
      return {
        count: demo.reveal.count,
        total: demo.pages[demo.position.page]?.glyphCount ?? -1,
        page: demo.position.page,
        block: demo.position.block,
        theme: stage.element.dataset.theme,
      };
    });
  await page.evaluate(() => window.sceneweaver?.clock.pause());

  await page.locator('[data-slot="story"]').click();
  let now = await state();
  expect(now.count).toBe(now.total);

  await page.keyboard.press('Space');
  now = await state();
  expect(now.count).toBe(0);
  expect(now.page + now.block).toBe(1);

  await page.locator('[data-slot="theme-dos"]').click();
  await page.waitForFunction(() => window.sceneweaver?.stage.element.dataset.theme === 'dos');
  expect(await page.locator('[data-slot="theme-dos"]').getAttribute('aria-pressed')).toBe('true');
  expect(await page.locator('[data-slot="theme-nes"]').getAttribute('aria-pressed')).toBe('false');

  await page.locator('[data-slot="theme-70s"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.sceneweaver?.stage.element.dataset.theme === '70s');
});
