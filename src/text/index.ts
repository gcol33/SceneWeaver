import { layoutAtoms, type Page, type TextBox } from './layout.ts';
import { parseMarkup, type MarkupContext } from './markup.ts';
import type { Measurer } from './measure.ts';
import { segmentTokens } from './segment.ts';

export type { Glyph, Line, Page, RevealHold, RevealTimeline, TextBox } from './layout.ts';
export { MarkupError, parseMarkup, type EmphasisStyle, type MarkupContext, type Token } from './markup.ts';
export { createCachedMeasurer, createCanvasMeasurer, type Measurer } from './measure.ts';
export {
  REVEAL_START,
  completeReveal,
  isRevealComplete,
  releaseHold,
  tickReveal,
  type RevealState,
} from './reveal.ts';
export { canBreakBetween, segmentTokens, type Atom } from './segment.ts';
export { fontShorthand, type TextStyle } from './style.ts';

/** Text needs more pages than its slot has. */
export class TextOverflowError extends Error {
  readonly pageCount: number;

  constructor(source: string, box: TextBox, pageCount: number) {
    super(
      `Text needs ${pageCount} pages of ${box.maxLines} lines at width ${box.width}, the slot holds one: "${source}"`,
    );
    this.name = 'TextOverflowError';
    this.pageCount = pageCount;
  }
}

/**
 * The text pipeline: markup source to finished pages for a box. The only way
 * text becomes glyph positions anywhere in the engine.
 */
export function layoutText(source: string, context: MarkupContext, box: TextBox, measurer: Measurer): Page[] {
  return layoutAtoms(segmentTokens(parseMarkup(source, context)), box, measurer);
}

/**
 * Lays out text for a slot that shows exactly one page and cannot paginate
 * (labels, log lines, buttons). Text that does not fit is an error.
 */
export function layoutFixedText(source: string, context: MarkupContext, box: TextBox, measurer: Measurer): Page {
  const pages = layoutText(source, context, box, measurer);
  if (pages.length !== 1) throw new TextOverflowError(source, box, pages.length);
  return pages[0] as Page;
}
