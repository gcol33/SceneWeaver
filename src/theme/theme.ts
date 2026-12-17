import type { EmphasisStyle, FontCoverage, MarkupContext } from '../text/index.ts';

/** One font file a theme needs. */
export interface FontSource {
  readonly family: string;
  /** Path relative to the page. */
  readonly url: string;
  readonly weight: number;
  readonly italic: boolean;
}

/** Font and size of one kind of text. Line height and box size belong to the slot. */
export interface TextRole {
  readonly family: string;
  readonly sizePx: number;
  readonly weight: number;
}

export interface ThemeColors {
  readonly stage: string;
  readonly panel: string;
  readonly panelBorder: string;
  readonly text: string;
  readonly dimText: string;
  readonly accent: string;
  readonly cursor: string;
}

/**
 * Design tokens of a theme: fonts, colours, emphasis. A theme has no say over
 * where text boxes are or how large they are.
 */
export interface Theme {
  readonly id: string;
  readonly name: string;
  readonly fonts: readonly FontSource[];
  /**
   * Families, in order, that draw a character the role's own font lacks.
   * Each must be one of `fonts`. A character none of them has is a build error.
   */
  readonly fallbackFamilies: readonly string[];
  readonly story: TextRole;
  readonly ui: TextRole;
  readonly colors: ThemeColors;
  /** Named colours authors may use in `{color=name}`. */
  readonly palette: Readonly<Record<string, string>>;
  readonly bold: EmphasisStyle;
  readonly italic: EmphasisStyle;
  readonly keywords: Readonly<Record<string, EmphasisStyle>>;
  /** Reveal speed of story text in characters per second. */
  readonly cps: number;
}

export function scaledRole(role: TextRole, scale = 1): TextRole {
  return scale === 1 ? role : { ...role, sizePx: role.sizePx * scale };
}

/** The markup context for one text role of a theme, in a given colour. */
export function markupContext(theme: Theme, role: TextRole, color: string, coverage: FontCoverage): MarkupContext {
  return {
    base: { family: role.family, sizePx: role.sizePx, weight: role.weight, italic: false, color, keyword: null },
    bold: theme.bold,
    italic: theme.italic,
    palette: theme.palette,
    keywords: theme.keywords,
    cps: theme.cps,
    fallbackFamilies: theme.fallbackFamilies,
    coverage,
  };
}
