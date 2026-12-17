import { expect, type Page } from '@playwright/test';
import type {} from '../../src/app/main.ts';

export interface OpenOptions {
  readonly theme?: string;
  /** Seed of the new game. */
  readonly seed?: number;
  /** Resume the autosave instead of starting a new game. */
  readonly resume?: boolean;
}

/** Opens the game and waits until it runs. Fails on any page error. */
export async function openGame(page: Page, options: OpenOptions = {}): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const params = new URLSearchParams({ theme: options.theme ?? 'nes', seed: String(options.seed ?? 1) });
  if (options.resume !== true) params.set('fresh', '1');
  await page.goto(`./?${params.toString()}`);
  await enterPassword(page);
  await page.waitForFunction(() => window.sceneweaver !== undefined, null, { timeout: 30_000 }).catch(() => {
    throw new Error(`The game did not start: ${errors.join('; ') || 'no page error'}`);
  });
  expect(errors).toEqual([]);
}

export async function enterPassword(page: Page) {
  const password = process.env.SCENEWEAVER_PASSWORD;
  if (password) {
    await page.locator('.password-char').first().focus();
    await page.keyboard.type(password);
    await page.locator('#password-overlay').waitFor({ state: 'detached' });
  }
}
