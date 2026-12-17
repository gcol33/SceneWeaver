import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkGlyphs } from '../check/text-check.ts';
import { createFontCoverage, type FontCoverageData } from '../font/coverage.ts';
import { FontFileError, readFontFile } from '../font/font-file.ts';
import { MODULE_SCHEMAS } from '../modules/schemas.ts';
import type { Story } from '../story/types.ts';
import type { FontCoverage } from '../text/index.ts';
import type { Theme } from '../theme/theme.ts';
import { CHOICE_SLOT_COUNT } from '../story/slots.ts';
import { CHECKED_SLOTS } from '../view/layout.ts';
import { engineTexts } from '../view/strings.ts';
import { compileStory, type CompileResult, type GameConfig, type GameFiles, type StoryText } from './compile.ts';
import type { Diagnostic } from './diagnostics.ts';

/** A game on disk: where it is and what the compiler needs to know about it. */
export interface GameContent {
  values: Record<string, unknown>;
  texts: StoryText[];
  assets: string[];
}

export interface Game {
  readonly adapt?: (story: Story) => Story;
  readonly content?: (root: string) => GameContent;
  /** Absolute path of the game's folder. */
  readonly root: string;
  readonly config: GameConfig;
}

export function diskFiles(root: string): GameFiles {
  return {
    list: (dir) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : []),
    readText: (path) => readFileSync(join(root, path), 'utf8'),
    exists: (path) => existsSync(join(root, path)) && statSync(join(root, path)).isFile(),
  };
}

/** Reads the coverage of every font file the themes declare. `publicDir` is what font URLs are relative to. */
export function readFontCoverage(themes: readonly Theme[], publicDir: string): FontCoverageData {
  const data: Record<string, readonly number[]> = {};
  for (const source of themes.flatMap((theme) => theme.fonts)) {
    if (data[source.url] !== undefined) continue;
    try {
      data[source.url] = readFontFile(readFileSync(resolve(publicDir, source.url))).ranges;
    } catch (error) {
      if (error instanceof FontFileError) throw new FontFileError(`${source.url}: ${error.message}`);
      throw error;
    }
  }
  return data;
}

export function coverageOf(themes: readonly Theme[], data: FontCoverageData): FontCoverage {
  return createFontCoverage(themes.flatMap((theme) => theme.fonts), data);
}

/** A compiled game with every check that needs no browser: the compiler's own and glyph coverage per theme. */
export interface GameBuild extends CompileResult {
  readonly fontCoverage: FontCoverageData;
}

/**
 * Compiles a game from disk and checks its texts, and the engine's own,
 * against the fonts of every theme.
 */
export function buildGame(game: Game, themes: readonly Theme[], publicDir: string): GameBuild {
  const compiled = compileStory({
    config: game.config,
    files: diskFiles(game.root),
    modules: MODULE_SCHEMAS,
    slots: { names: Object.keys(CHECKED_SLOTS), choiceSlots: CHOICE_SLOT_COUNT },
  });
  const fontCoverage = readFontCoverage(themes, publicDir);
  const content = game.content?.(game.root);
  const assets = [...new Set([...compiled.assets, ...content?.assets ?? []])];
  for (const file of content?.assets ?? []) {
    if (!diskFiles(game.root).exists(file)) throw new Error('Missing module asset ' + file);
  }
  const texts = [...compiled.texts, ...content?.texts ?? [], ...engineTexts(MODULE_SCHEMAS.map((module) => module.id), themes, game.config.title)];
  const glyphProblems: Diagnostic[] = checkGlyphs(texts, themes, coverageOf(themes, fontCoverage));
  const diagnostics = [...compiled.diagnostics, ...glyphProblems];
  const failed = diagnostics.some((diagnostic) => diagnostic.severity === 'error');
  return { story: failed || !compiled.story ? null : { ...(game.adapt ? game.adapt(compiled.story) : compiled.story), content: content?.values }, diagnostics, texts, assets, fontCoverage };
}
