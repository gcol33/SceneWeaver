import { RuntimeRegistry, type GameContext, type ModuleRuntime } from '../../src/game/context.ts';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import type { Story } from '../../src/story/types.ts';
import type { Page } from '../../src/text/index.ts';

/** A page of `glyphs` glyphs revealed 10 ms apart, with holds before the given glyph indices. */
export function fakePage(glyphs: number, holds: readonly number[] = []): Page {
  const revealAt = Array.from({ length: glyphs }, (_, i) => (i + 1) * 10);
  return { lines: [], glyphCount: glyphs, timeline: { revealAt, holds: holds.map((index) => ({ index, atMs: index * 10 })) } };
}

/**
 * A game context without a browser. By default every text block is one page
 * of as many glyphs as it has characters; `pagesOf` overrides that per source.
 */
export function testContext(
  story: Story,
  options: { modules?: readonly ModuleRuntime[]; pagesOf?: (source: string) => readonly Page[] } = {},
): GameContext {
  return {
    story,
    modules: new RuntimeRegistry(options.modules ?? MODULE_RUNTIMES),
    pages: options.pagesOf ?? ((source) => [fakePage(source.length)]),
  };
}
