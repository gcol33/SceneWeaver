declare module 'virtual:sceneweaver/game' {
  import type { FontCoverageData } from './font/coverage.ts';
  import type { Story } from './story/types.ts';

  /** The compiled story of the game this build is for. */
  export const diskFonts: Record<string, string>;
  export const story: Story;
  /** Covered code-point ranges of every font file the themes declare. */
  export const fontCoverage: FontCoverageData;
}

declare module 'virtual:sceneweaver/texts' {
  import type { StoryText } from './compiler/compile.ts';

  /** Every text of the game and the engine that the player can see. */
  export const texts: readonly StoryText[];
}
