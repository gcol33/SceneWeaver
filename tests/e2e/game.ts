import { expect, type Page } from '@playwright/test';
import { andiGame } from '../../games/andi.ts';
import { buildGame } from '../../src/compiler/node.ts';
import type { Story } from '../../src/story/types.ts';
import { THEMES } from '../../src/theme/themes.ts';

/** The story the built page runs, compiled the same way for the tests' own expectations. */
export function compiledStory(): Story {
  const build = buildGame(andiGame, THEMES, 'public');
  if (build.story === null) throw new Error('The game does not compile');
  return build.story;
}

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
  await page.goto(`/?${params.toString()}`);
  await page.waitForFunction(() => window.sceneweaver !== undefined, null, { timeout: 30_000 }).catch(() => {
    throw new Error(`The game did not start: ${errors.join('; ') || 'no page error'}`);
  });
  expect(errors).toEqual([]);
}
