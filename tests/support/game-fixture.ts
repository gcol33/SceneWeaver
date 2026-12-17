import { compileStory, type CompileResult, type GameConfig, type GameFiles } from '../../src/compiler/compile.ts';
import type { Diagnostic } from '../../src/compiler/diagnostics.ts';
import type { ModuleSchema } from '../../src/compiler/module-schema.ts';
import { MODULE_SCHEMAS } from '../../src/modules/schemas.ts';
import type { Story } from '../../src/story/types.ts';

export const FIXTURE_CONFIG: GameConfig = {
  title: 'Fixture',
  scenesDir: 'scenes',
  assetDirs: { background: 'assets/bg', sprite: 'assets/char', music: 'assets/music', sfx: 'assets/sfx' },
  start: 'start',
  restart: 'start',
  defaultMusic: null,
  defaultEndingTitle: 'The end',
};

export const FIXTURE_SLOTS = { names: ['story', 'choice', 'endingTitle', 'caption'], choiceSlots: 4 };

/** Game files held in memory: path from the game root to content. */
export function memoryFiles(files: Readonly<Record<string, string>>): GameFiles {
  return {
    list: (dir) => Object.keys(files).filter((path) => path.startsWith(`${dir}/`) && !path.slice(dir.length + 1).includes('/')).map((path) => path.slice(dir.length + 1)),
    readText: (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`No file ${path}`);
      return content;
    },
    exists: (path) => path in files,
  };
}

/** A scene file from frontmatter lines and a body. */
export function scene(frontmatter: string, body = ''): string {
  return `---\n${frontmatter.trim()}\n---\n\n${body.trim()}\n`;
}

/**
 * Compiles scenes given as id to file content. Scene files are named after
 * their key; `extra` adds other files such as assets.
 */
export function compileScenes(
  scenes: Readonly<Record<string, string>>,
  options: { extra?: Readonly<Record<string, string>>; config?: Partial<GameConfig>; modules?: readonly ModuleSchema[]; choiceSlots?: number } = {},
): CompileResult {
  const files: Record<string, string> = { ...options.extra };
  for (const [id, content] of Object.entries(scenes)) files[`scenes/${id}.md`] = content;
  return compileStory({
    config: { ...FIXTURE_CONFIG, ...options.config },
    files: memoryFiles(files),
    modules: options.modules ?? MODULE_SCHEMAS,
    slots: { ...FIXTURE_SLOTS, choiceSlots: options.choiceSlots ?? FIXTURE_SLOTS.choiceSlots },
  });
}

/** Compiles scenes that must have no errors and returns the story. */
export function storyOf(scenes: Readonly<Record<string, string>>, options: Parameters<typeof compileScenes>[1] = {}): Story {
  const result = compileScenes(scenes, options);
  if (result.story === null) {
    throw new Error(`Fixture does not compile:\n${result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code} ${d.message}`).join('\n')}`);
  }
  return result.story;
}

export function codes(diagnostics: readonly Diagnostic[], severity: Diagnostic['severity']): string[] {
  return diagnostics.filter((diagnostic) => diagnostic.severity === severity).map((diagnostic) => diagnostic.code);
}

export function find(diagnostics: readonly Diagnostic[], code: string): Diagnostic {
  const found = diagnostics.find((diagnostic) => diagnostic.code === code);
  if (found === undefined) throw new Error(`No "${code}" among: ${diagnostics.map((d) => d.code).join(', ') || 'nothing'}`);
  return found;
}
