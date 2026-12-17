import type { Token } from './markup.ts';
import type { TextStyle } from './style.ts';

/**
 * One unit of the text flow after segmentation.
 *
 * - `glyph`: one grapheme cluster that is drawn.
 * - `space`: one collapsed run of breaking whitespace. It is a break
 *   opportunity and is dropped when the line breaks there.
 * - `break`: forced line break.
 */
export interface Atom {
  readonly kind: 'glyph' | 'space' | 'break';
  readonly char: string;
  readonly style: TextStyle;
  /** Reveal speed of this atom in characters per second. */
  readonly cps: number;
  /** Timed pause before this atom is revealed, in milliseconds. */
  readonly delayMs: number;
  /** The reveal stops before this atom until the player advances. */
  readonly hold: boolean;
  /** A line may end between the previous glyph and this one without a space. */
  readonly breakBefore: boolean;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

const ZERO_WIDTH_SPACE = '\u200B';
/** Whitespace that never ends a line and is drawn at its own width. */
const NON_BREAKING_SPACE = /^[\u00A0\u2007\u202F]$/;
const BREAKING_SPACE = /^\s+$/;

/** Ideographs, kana, full-width forms and emoji: a line may end on either side. */
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Emoji_Presentation}\uFE0F\u3000-\u303F\uFF00-\uFFEF]/u;
/** Characters that may not start a line. */
const NO_LINE_START = /^[,.!?;:)\]}%'"’”»…、。，．！？：；）］｝」』】〉》〕ー々ゝゞ・]/u;
/** Characters that may not end a line. */
const NO_LINE_END = /[([{'"‘“«$£€#（［｛「『【〈《〔]$/u;
const LETTER = /^\p{L}/u;
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]/u;
const LETTER_OR_DIGIT_END = /[\p{L}\p{N}]$/u;
const EM_DASH = '\u2014';
/** Hyphen and en dash: a line may end after them. */
const BREAK_AFTER_DASH = /^[\u2010\u2013]$/;

/**
 * Whether a line may end between two adjacent glyphs with no space between
 * them. `beforePrevious` is the glyph before `previous`, if any.
 */
export function canBreakBetween(beforePrevious: string | null, previous: string, next: string): boolean {
  if (NO_LINE_START.test(next) || NO_LINE_END.test(previous)) return false;
  if (NON_BREAKING_SPACE.test(previous) || NON_BREAKING_SPACE.test(next)) return false;
  if (WIDE.test(previous) || WIDE.test(next)) return true;
  if (previous === EM_DASH || next === EM_DASH) return previous !== next;
  if (BREAK_AFTER_DASH.test(previous)) return true;
  if (previous === '-') {
    return beforePrevious !== null && LETTER_OR_DIGIT_END.test(beforePrevious) && LETTER_OR_DIGIT.test(next);
  }
  if (previous === '/') return LETTER.test(next);
  return false;
}

/**
 * Flattens tokens into atoms: grapheme clusters with their style and timing
 * (text is first put in composed normal form, so "e" + combining acute is "é"),
 * whitespace runs collapsed to one space, no space at the start or end of a
 * line the author forced, and a break opportunity marked wherever a line may
 * end without a space.
 */
export function segmentTokens(tokens: readonly Token[]): Atom[] {
  const atoms: Atom[] = [];
  let pendingDelayMs = 0;
  let pendingHold = false;
  let pendingZeroWidthBreak = false;
  /** The last two glyphs since the last space or break; reset by those. */
  let previous: string | null = null;
  let beforePrevious: string | null = null;

  const push = (kind: Atom['kind'], char: string, style: TextStyle, cps: number, breakBefore: boolean): void => {
    atoms.push({ kind, char, style, cps, delayMs: pendingDelayMs, hold: pendingHold, breakBefore });
    pendingDelayMs = 0;
    pendingHold = false;
  };

  const dropTrailingSpace = (): void => {
    const last = atoms.at(-1);
    if (last?.kind === 'space') {
      atoms.pop();
      pendingDelayMs += last.delayMs;
      pendingHold ||= last.hold;
    }
  };

  for (const token of tokens) {
    if (token.kind === 'pause') {
      pendingDelayMs += token.seconds * 1000;
    } else if (token.kind === 'hold') {
      pendingHold = true;
    } else if (token.kind === 'break') {
      dropTrailingSpace();
      const anchor = atoms.at(-1);
      if (anchor === undefined) continue;
      push('break', '\n', anchor.style, anchor.cps, false);
      previous = null;
      beforePrevious = null;
    } else {
      for (const { segment } of graphemes.segment(token.text.normalize('NFC'))) {
        if (segment === ZERO_WIDTH_SPACE) {
          pendingZeroWidthBreak = previous !== null;
        } else if (BREAKING_SPACE.test(segment) && !NON_BREAKING_SPACE.test(segment)) {
          const last = atoms.at(-1);
          if (last !== undefined && last.kind === 'glyph') push('space', ' ', token.style, token.cps, false);
          previous = null;
          beforePrevious = null;
          pendingZeroWidthBreak = false;
        } else {
          const breakBefore =
            previous !== null && (pendingZeroWidthBreak || canBreakBetween(beforePrevious, previous, segment));
          push('glyph', segment, token.style, token.cps, breakBefore);
          beforePrevious = previous;
          previous = segment;
          pendingZeroWidthBreak = false;
        }
      }
    }
  }
  dropTrailingSpace();
  while (atoms.at(-1)?.kind === 'break') atoms.pop();
  return atoms;
}
