import { expect, test, type Page } from '@playwright/test';
import { compiledStory, openGame } from './game.ts';
import { THEME_IDS } from './matrix.ts';

const story = compiledStory();
const start = story.scenes[story.start];
if (start === undefined) throw new Error('No start scene');

type Handle = NonNullable<typeof window.sceneweaver>;

/** What the game is showing, read from the page. */
function snapshot(page: Page) {
  return page.evaluate(() => {
    const { game, audio, stage } = window.sceneweaver as Handle;
    const { run } = game.state;
    return {
      scene: run.scene,
      phase: run.phase,
      block: run.block,
      page: run.page,
      revealed: run.reveal.count,
      glyphs: game.model.page?.glyphCount ?? 0,
      choices: game.model.choices.map((choice) => choice.label),
      canGoBack: game.model.canGoBack,
      settings: game.state.settings,
      track: audio.track,
      theme: stage.element.dataset.theme,
      flags: run.flags,
    };
  });
}

/** Stops the clock so that only the test's own inputs change the game. */
async function pause(page: Page): Promise<void> {
  await page.evaluate(() => (window.sceneweaver as Handle).clock.pause());
}

/** Clicks through the text on screen with the mouse until the choices are offered. */
async function readWithClicks(page: Page): Promise<void> {
  const box = page.locator('[data-slot="story"]');
  for (let i = 0; i < 400; i++) {
    if ((await snapshot(page)).phase !== 'text') return;
    await box.click();
  }
  throw new Error('The text did not end');
}

/** Rectangles of every slot on the stage, hidden ones included, by slot name. */
function slotRects(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const rects: Record<string, string> = {};
    for (const element of document.querySelectorAll<HTMLElement>('.sw-stage [data-slot]')) {
      const rect = element.getBoundingClientRect();
      rects[element.dataset.slot as string] = [rect.left, rect.top, rect.width, rect.height].join(',');
    }
    return rects;
  });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('a new game shows the start scene: background, music, first block, no choices yet', async ({ page }) => {
  await openGame(page, { theme: '70s' });
  await pause(page);
  const now = await snapshot(page);
  expect(now).toMatchObject({ scene: story.start, phase: 'text', block: 0, page: 0, choices: [], canGoBack: false });
  expect(now.track).toBe(start.music ?? story.defaultMusic);
  const background = await page.locator('.sw-background').evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(background).toContain(`game/${start.background as string}`);
  await expect(page.locator('[data-slot="story"]')).toHaveAttribute('data-shown', 'true');
  await expect(page.locator('[data-slot^="choice-"][data-shown="true"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="hud-back"]')).toHaveAttribute('aria-disabled', 'true');
});

test('every image and sound file the story names is served', async ({ page, request }) => {
  await openGame(page);
  const assets = new Set<string>();
  for (const scene of Object.values(story.scenes)) {
    for (const file of [scene.background, scene.music, ...scene.sprites.map((sprite) => sprite.file), ...scene.choices.map((choice) => choice.sfx)]) {
      if (file !== null) assets.add(file);
    }
  }
  if (story.defaultMusic !== null) assets.add(story.defaultMusic);
  expect(assets.size).toBeGreaterThan(50);
  for (const asset of assets) {
    const response = await request.head(`/game/${asset}`);
    expect(response.status(), asset).toBe(200);
  }
});

test('the background image of the start scene loads and is drawn', async ({ page }) => {
  await openGame(page);
  const loaded = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth;
  }, `game/${start.background as string}`);
  expect(loaded).toBeGreaterThan(0);
});

test('mouse: a click completes the reveal, the next click moves on, a click on a choice enters its scene', async ({ page }) => {
  await openGame(page);
  await pause(page);
  const box = page.locator('[data-slot="story"]');
  await box.click();
  let now = await snapshot(page);
  expect(now.revealed).toBe(now.glyphs);
  expect(now.block + now.page).toBe(0);
  await box.click();
  now = await snapshot(page);
  expect(now.block + now.page).toBe(1);
  expect(now.revealed).toBe(0);

  await readWithClicks(page);
  now = await snapshot(page);
  expect(now.phase).toBe('choices');
  expect(now.choices).toEqual(start.choices.map((choice) => choice.label));
  const buttons = page.locator('[data-slot^="choice-"][data-shown="true"]');
  await expect(buttons).toHaveCount(now.choices.length);
  await expect(buttons.first()).toHaveText(now.choices[0] as string);

  await buttons.first().click();
  now = await snapshot(page);
  expect(now.scene).toBe(start.choices[0]?.target);
  expect(now.phase).toBe('text');
  expect(now.canGoBack).toBe(true);
});

test('keyboard: space and enter go on, a number key takes a choice, backspace goes back', async ({ page }) => {
  await openGame(page);
  await pause(page);
  await page.keyboard.press('Space');
  let now = await snapshot(page);
  expect(now.revealed).toBe(now.glyphs);
  for (let i = 0; i < 400 && (await snapshot(page)).phase === 'text'; i++) await page.keyboard.press('Enter');
  now = await snapshot(page);
  expect(now.phase).toBe('choices');
  await page.keyboard.press('1');
  expect((await snapshot(page)).scene).toBe(start.choices[0]?.target);
  await page.keyboard.press('Backspace');
  now = await snapshot(page);
  expect(now).toMatchObject({ scene: story.start, phase: 'choices', canGoBack: false });
});

test('a focused button is pressed with enter', async ({ page }) => {
  await openGame(page);
  await pause(page);
  await page.locator('[data-slot="hud-skip"]').focus();
  await page.keyboard.press('Enter');
  expect((await snapshot(page)).settings.skip).toBe(true);
  await expect(page.locator('[data-slot="hud-skip"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the back button returns to the choices before the last choice', async ({ page }) => {
  await openGame(page);
  await pause(page);
  await readWithClicks(page);
  await page.locator('[data-slot="choice-0"]').click();
  await expect(page.locator('[data-slot="hud-back"]')).toHaveAttribute('aria-disabled', 'false');
  await page.locator('[data-slot="hud-back"]').click();
  expect(await snapshot(page)).toMatchObject({ scene: story.start, phase: 'choices' });
  await expect(page.locator('[data-slot="hud-back"]')).toHaveAttribute('aria-disabled', 'true');
});

test('auto, skip and fast are toggles that show their state', async ({ page }) => {
  await openGame(page);
  await pause(page);
  for (const [name, read] of [
    ['auto', (settings: { auto: boolean }) => settings.auto],
    ['skip', (settings: { skip: boolean }) => settings.skip],
    ['fast', (settings: { speed: string }) => settings.speed === 'fast'],
  ] as const) {
    const button = page.locator(`[data-slot="hud-${name}"]`);
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(read((await snapshot(page)).settings as never)).toBe(true);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  }
});

test('auto mode reads on by itself; skip mode rushes text that was read and stops at text that was not', async ({ page }) => {
  await openGame(page);
  await pause(page);
  await page.locator('[data-slot="hud-auto"]').click();
  const reachedChoices = await page.evaluate(() => {
    const { clock, game } = window.sceneweaver as Handle;
    for (let i = 0; i < 20_000 && game.state.run.phase === 'text'; i++) clock.step(100);
    return game.state.run.phase;
  });
  expect(reachedChoices).toBe('choices');
  await page.locator('[data-slot="hud-auto"]').click();

  await page.locator('[data-slot="choice-0"]').click();
  await page.locator('[data-slot="hud-back"]').click();
  await page.locator('[data-slot="hud-skip"]').click();
  await page.evaluate(() => (window.sceneweaver as Handle).game.dispatch({ type: 'restart', full: false }));
  const afterSkip = await page.evaluate(() => {
    const { clock, game } = window.sceneweaver as Handle;
    for (let i = 0; i < 200; i++) clock.step(100);
    return { scene: game.state.run.scene, phase: game.state.run.phase };
  });
  expect(afterSkip).toEqual({ scene: story.start, phase: 'choices' });
  await page.locator('[data-slot="choice-0"]').click();
  const unread = await page.evaluate(() => {
    const { clock, game } = window.sceneweaver as Handle;
    for (let i = 0; i < 1000; i++) clock.step(100);
    return { phase: game.state.run.phase, block: game.state.run.block, wasRead: game.state.run.blockWasRead };
  });
  // The first block of that scene was shown before going back, so skip mode passes it and waits at the second.
  expect(unread).toEqual({ phase: 'text', block: 1, wasRead: false });
});

test('save and load: the load button brings back the saved moment', async ({ page }) => {
  await openGame(page);
  await pause(page);
  await readWithClicks(page);
  await page.locator('[data-slot="hud-save"]').click();
  const saved = await page.evaluate(() => JSON.stringify((window.sceneweaver as Handle).game.state));
  await page.locator('[data-slot="choice-0"]').click();
  await readWithClicks(page);
  expect((await snapshot(page)).scene).not.toBe(story.start);
  await page.locator('[data-slot="hud-load"]').click();
  expect(await page.evaluate(() => JSON.stringify((window.sceneweaver as Handle).game.state))).toBe(saved);
  const now = await snapshot(page);
  expect(now.choices).toEqual(start.choices.map((choice) => choice.label));
});

test('the autosave resumes the game after the page is reloaded; a manual save survives too', async ({ page }) => {
  await openGame(page, { seed: 3 });
  await pause(page);
  await readWithClicks(page);
  await page.locator('[data-slot="choice-0"]').click();
  await readWithClicks(page);
  await page.locator('[data-slot="hud-save"]').click();
  const before = await page.evaluate(() => (window.sceneweaver as Handle).game.state);

  await openGame(page, { seed: 99, resume: true });
  await pause(page);
  const resumed = await page.evaluate(() => (window.sceneweaver as Handle).game.state);
  expect(resumed).toEqual(before);

  await openGame(page, { seed: 99 });
  await pause(page);
  expect((await snapshot(page)).scene).toBe(story.start);
  await page.locator('[data-slot="hud-load"]').click();
  expect(await page.evaluate(() => (window.sceneweaver as Handle).game.state)).toEqual(before);
});

test('a corrupt save is refused with a message and the game stays as it is', async ({ page }) => {
  await openGame(page);
  await pause(page);
  const key = await page.evaluate(() => {
    const title = (window.sceneweaver as Handle).game.context.story.title;
    for (const slot of ['1', 'auto']) localStorage.setItem(`sceneweaver:${title}:${slot}`, '{"format":"sceneweaver-save","version":1,"story":"' + title + '","state":{"run":{"scene":"nowhere"}}}');
    return `sceneweaver:${title}:1`;
  });
  const before = await page.evaluate(() => JSON.stringify((window.sceneweaver as Handle).game.state));
  await page.locator('[data-slot="hud-load"]').click();
  await expect(page.locator('[data-slot="notice"]')).toHaveAttribute('data-shown', 'true');
  await expect(page.locator('[data-slot="notice"]')).toHaveText('This save cannot be loaded.');
  expect(await page.evaluate(() => (window.sceneweaver as Handle).game.lastError)).toMatch(/^The save is damaged or belongs to a different version of the story: /);
  expect(await page.evaluate(() => JSON.stringify((window.sceneweaver as Handle).game.state))).toBe(before);
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toContain('nowhere');

  // The message lies over the story box; the next input anywhere on the stage puts it away.
  await page.locator('[data-slot="notice"]').click();
  await expect(page.locator('[data-slot="notice"]')).toHaveAttribute('data-shown', 'false');

  // A corrupt autosave: the game starts new and says so.
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/?theme=nes&seed=1');
  await page.waitForFunction(() => window.sceneweaver !== undefined);
  expect((await snapshot(page)).scene).toBe(story.start);
  await expect(page.locator('[data-slot="notice"]')).toHaveText('This save cannot be loaded.');
  expect(errors.join('\n')).toMatch(/The save is damaged/);
});

test('the audio manager follows the state: music per scene, nothing restarted for the same track', async ({ page }) => {
  await openGame(page);
  await pause(page);
  const withOtherMusic = Object.values(story.scenes).find((scene) => scene.music !== null && scene.music !== (start.music ?? story.defaultMusic));
  if (withOtherMusic === undefined) throw new Error('The story has one music track only');
  const tracks = await page.evaluate((sceneId) => {
    const { game, audio } = window.sceneweaver as Handle;
    const first = audio.track;
    game.load(game.previewState(sceneId, ['Text.'], 0));
    const second = audio.track;
    game.load(game.previewState(game.context.story.start, ['Text.'], 0));
    return { first, second, third: audio.track, sources: [...document.querySelectorAll('audio')].length };
  }, withOtherMusic.id);
  expect(tracks.first).toBe(start.music ?? story.defaultMusic);
  expect(tracks.second).toBe(withOtherMusic.music);
  expect(tracks.third).toBe(tracks.first);
});

test('the theme button switches to the next theme and keeps the game where it is', async ({ page }) => {
  await openGame(page, { theme: 'nes' });
  await pause(page);
  await readWithClicks(page);
  await page.locator('[data-slot="choice-0"]').click();
  const before = await snapshot(page);
  await page.locator('[data-slot="hud-theme"]').click();
  await page.waitForFunction(() => window.sceneweaver?.stage.element.dataset.theme !== 'nes');
  const after = await snapshot(page);
  expect(after.theme).not.toBe('nes');
  expect(after).toMatchObject({ scene: before.scene, phase: before.phase, block: before.block, flags: before.flags });
  await expect(page.locator('[data-slot="hud-theme"]')).not.toHaveText('NES');
});

test('no slot moves or changes size while the game is played with mouse and keyboard', async ({ page }) => {
  await openGame(page, { theme: 'dragonball' });
  const first = await slotRects(page);
  expect(Object.keys(first).length).toBeGreaterThan(15);
  const changes: string[] = [];
  const check = async (when: string): Promise<void> => {
    const now = await slotRects(page);
    for (const [slot, rect] of Object.entries(first)) {
      if (now[slot] !== rect) changes.push(`${when}: ${slot} ${rect} -> ${String(now[slot])}`);
    }
    if (Object.keys(now).length !== Object.keys(first).length) changes.push(`${when}: slot count ${Object.keys(now).length}`);
  };

  // The clock runs: text reveals between the inputs.
  const box = page.locator('[data-slot="story"]');
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(120);
    await check(`reveal ${i}`);
  }
  for (const name of ['back', 'auto', 'skip', 'fast', 'save', 'load', 'theme']) {
    await page.locator(`[data-slot="hud-${name}"]`).hover();
    await check(`hover ${name}`);
  }
  await page.locator('[data-slot="hud-fast"]').click();
  await check('fast on');
  for (let i = 0; i < 400 && (await snapshot(page)).phase === 'text'; i++) {
    await box.click();
    if (i % 5 === 0) await check(`click ${i}`);
  }
  await check('choices shown');
  const buttons = page.locator('[data-slot^="choice-"][data-shown="true"]');
  for (let i = 0; i < (await buttons.count()); i++) {
    await buttons.nth(i).hover();
    await check(`hover choice ${i}`);
  }
  await buttons.first().focus();
  await check('focus choice');
  await page.keyboard.press('Enter');
  await check('choice taken');
  await page.waitForTimeout(200);
  await check('next scene revealing');
  await page.keyboard.press('Backspace');
  await check('back');
  await page.locator('[data-slot="hud-save"]').click();
  await page.locator('[data-slot="hud-load"]').click();
  await check('save and load');
  expect(changes).toEqual([]);
});

test('hidden choice slots take no clicks and show nothing', async ({ page }) => {
  await openGame(page);
  await pause(page);
  const hidden = page.locator('[data-slot="choice-0"]');
  await expect(hidden).toHaveAttribute('data-shown', 'false');
  await expect(hidden).toBeHidden();
  const before = await snapshot(page);
  await hidden.dispatchEvent('click');
  expect(await snapshot(page)).toEqual(before);
});

test('choice labels and button labels sit inside their slots under every theme', async ({ page }) => {
  for (const theme of THEME_IDS) {
    await openGame(page, { theme });
    await pause(page);
    const problems = await page.evaluate(() => {
      const { game } = window.sceneweaver as Handle;
      while (game.state.run.phase === 'text') game.dispatch({ type: 'advance' });
      const found: string[] = [];
      for (const slot of document.querySelectorAll<HTMLElement>('.sw-stage [role="button"][data-shown="true"]')) {
        const area = slot.querySelector('.sw-slot-text')?.getBoundingClientRect();
        if (area === undefined) continue;
        for (const glyph of slot.querySelectorAll('.sw-glyph')) {
          const rect = glyph.getBoundingClientRect();
          if (rect.left < area.left - 0.05 || rect.right > area.right + 0.05 || rect.top < area.top - 0.05 || rect.bottom > area.bottom + 0.05) {
            found.push(`${slot.dataset.slot ?? ''}: glyph "${glyph.textContent}" leaves the text area`);
          }
        }
      }
      return found;
    });
    expect(problems, theme).toEqual([]);
  }
});
