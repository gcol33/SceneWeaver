import type { Measurer } from './measure.ts';
import type { Atom } from './segment.ts';
import { fontShorthand, type TextStyle } from './style.ts';

/** The fixed area text is laid out into, in virtual pixels. */
export interface TextBox {
  readonly width: number;
  readonly lineHeight: number;
  /** Lines per page. */
  readonly maxLines: number;
  /**
   * Where text sits in the box when it is smaller than the box. `start`: lines
   * begin at the left edge, the first line at the top. `center`: each line is
   * centred, and so is the block of lines between top and bottom.
   */
  readonly align: 'start' | 'center';
}

export interface Glyph {
  /** Left edge relative to the box. */
  readonly x: number;
  /** Advance width of the grapheme drawn on its own. */
  readonly w: number;
  readonly char: string;
  readonly style: TextStyle;
  /** Position in the page's reveal order, starting at 0. */
  readonly revealIndex: number;
}

export interface Line {
  /** Top edge relative to the box. */
  readonly y: number;
  /** Left edge of the first glyph relative to the box. */
  readonly x: number;
  /** Distance from the first glyph's left edge to the last glyph's right edge. */
  readonly width: number;
  readonly glyphs: readonly Glyph[];
}

/** A point where the reveal stops until the player advances. */
export interface RevealHold {
  /** Reveal index of the first glyph kept hidden by the hold. */
  readonly index: number;
  /** Timeline position at which the reveal stops. */
  readonly atMs: number;
}

/** When each glyph of a page appears, measured from the moment the page is shown. */
export interface RevealTimeline {
  /** `revealAt[i]` is the time in milliseconds at which glyph `i` becomes visible. */
  readonly revealAt: readonly number[];
  readonly holds: readonly RevealHold[];
}

/** A finished page: every glyph placed, and the schedule to reveal them. */
export interface Page {
  readonly lines: readonly Line[];
  readonly glyphCount: number;
  readonly timeline: RevealTimeline;
}

interface Placed {
  readonly atom: Atom;
  readonly x: number;
  readonly w: number;
  readonly delayMs: number;
  readonly hold: boolean;
}

interface RunMetrics {
  /** Left edge of each glyph relative to the run start. */
  readonly xs: number[];
  /** Width of each glyph measured on its own. */
  readonly ws: number[];
  /** Advance of the run up to and including each glyph, which is the right edge of that glyph's box. */
  readonly ends: number[];
}

/**
 * Zero-width non-joiner, put between the graphemes of a string that is
 * measured. Every grapheme is drawn on its own, so a ligature such as "fi"
 * can never be drawn; without the non-joiner the measured string would form
 * it and the letters after it would sit one glyph too far left. Kerning is
 * still applied across it.
 */
const LIGATURE_BREAK = '\u200C';

/**
 * How far a line may exceed the box and still fit, in pixels. Browsers report
 * text widths as 32-bit floats, so a line that fills the box exactly (45
 * cells of 20.8 px in a 936 px box) can sum to a few millionths more.
 */
const FIT_SLACK = 0.001;

/**
 * Measures a run of adjacent glyphs as the text it forms. Consecutive glyphs of
 * one style are measured as growing prefixes of their joined string. A glyph's
 * box ends where the prefix that ends with it ends, so kerning between two
 * glyphs moves the second of them, as it does in shaped text.
 */
function measureRun(glyphs: readonly Atom[], measurer: Measurer): RunMetrics {
  const xs: number[] = [];
  const ws: number[] = [];
  const ends: number[] = [];
  let chunkStart = 0;
  let chunkText = '';
  let chunkStyle: TextStyle | null = null;
  let advance = 0;
  for (const glyph of glyphs) {
    if (glyph.style !== chunkStyle) {
      chunkStart = advance;
      chunkText = '';
      chunkStyle = glyph.style;
    }
    const font = fontShorthand(glyph.style);
    const w = measurer.width(font, glyph.char);
    chunkText += chunkText === '' ? glyph.char : LIGATURE_BREAK + glyph.char;
    advance = chunkStart + measurer.width(font, chunkText);
    xs.push(advance - w);
    ws.push(w);
    ends.push(advance);
  }
  return { xs, ws, ends };
}

/** Right edge of a run cut after `count` glyphs. */
function extentOf(run: RunMetrics, count: number): number {
  return run.ends[count - 1] as number;
}

/**
 * Breaks atoms into lines no wider than `width`.
 *
 * Greedy first fit: a word goes on the current line if it fits, otherwise the
 * line ends at the last break opportunity that fits. A word wider than the box
 * is cut between graphemes. The space at a line end is dropped, and the pause
 * or hold it carried moves to the next glyph.
 */
function breakLines(atoms: readonly Atom[], width: number, measurer: Measurer): Placed[][] {
  const lines: Placed[][] = [];
  let line: Placed[] = [];
  let cursor = 0;
  let pendingSpace: Atom | null = null;
  let carriedDelayMs = 0;
  let carriedHold = false;

  const place = (atom: Atom, x: number, w: number): void => {
    line.push({ atom, x, w, delayMs: atom.delayMs + carriedDelayMs, hold: atom.hold || carriedHold });
    carriedDelayMs = 0;
    carriedHold = false;
  };

  const carryTimingOf = (atom: Atom): void => {
    carriedDelayMs += atom.delayMs;
    carriedHold ||= atom.hold;
  };

  const endLine = (): void => {
    if (pendingSpace !== null) {
      carryTimingOf(pendingSpace);
      pendingSpace = null;
    }
    lines.push(line);
    line = [];
    cursor = 0;
  };

  const spaceWidth = (space: Atom): number => measurer.width(fontShorthand(space.style), ' ');

  const commit = (word: readonly Atom[], run: RunMetrics, count: number): void => {
    if (pendingSpace !== null) {
      const w = spaceWidth(pendingSpace);
      place(pendingSpace, cursor, w);
      cursor += w;
      pendingSpace = null;
    }
    for (let k = 0; k < count; k++) {
      place(word[k] as Atom, cursor + (run.xs[k] as number), run.ws[k] as number);
    }
    cursor += run.ends[count - 1] as number;
  };

  const placeWord = (word: readonly Atom[]): void => {
    let rest = word;
    while (rest.length > 0) {
      const run = measureRun(rest, measurer);
      const lead = pendingSpace === null ? 0 : spaceWidth(pendingSpace);
      const available = width - cursor - lead + FIT_SLACK;
      if (extentOf(run, rest.length) <= available) {
        commit(rest, run, rest.length);
        return;
      }
      let cut = 0;
      for (let k = rest.length - 1; k > 0; k--) {
        if ((rest[k] as Atom).breakBefore && extentOf(run, k) <= available) {
          cut = k;
          break;
        }
      }
      if (cut === 0) {
        if (line.length > 0) {
          endLine();
          continue;
        }
        cut = 1;
        while (cut < rest.length && extentOf(run, cut + 1) <= width + FIT_SLACK) cut++;
      }
      commit(rest, run, cut);
      endLine();
      rest = rest.slice(cut);
    }
  };

  let i = 0;
  while (i < atoms.length) {
    const atom = atoms[i] as Atom;
    if (atom.kind === 'break') {
      carryTimingOf(atom);
      endLine();
      i++;
    } else if (atom.kind === 'space') {
      pendingSpace = atom;
      i++;
    } else {
      let end = i + 1;
      while (end < atoms.length && (atoms[end] as Atom).kind === 'glyph') end++;
      placeWord(atoms.slice(i, end));
      i = end;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

function buildPage(lines: readonly Placed[][], box: TextBox): Page {
  const revealAt: number[] = [];
  const holds: RevealHold[] = [];
  let timeMs = 0;
  const top = box.align === 'center' ? ((box.maxLines - lines.length) * box.lineHeight) / 2 : 0;
  const pageLines = lines.map((placedLine, row): Line => {
    const lastPlaced = placedLine.at(-1);
    const lineWidth = lastPlaced === undefined ? 0 : lastPlaced.x + lastPlaced.w;
    const offset = box.align === 'center' ? (box.width - lineWidth) / 2 : 0;
    const glyphs = placedLine.map((placed): Glyph => {
      const revealIndex = revealAt.length;
      timeMs += placed.delayMs;
      if (placed.hold) holds.push({ index: revealIndex, atMs: timeMs });
      timeMs += 1000 / placed.atom.cps;
      revealAt.push(timeMs);
      return { x: offset + placed.x, w: placed.w, char: placed.atom.char, style: placed.atom.style, revealIndex };
    });
    return { y: top + row * box.lineHeight, x: offset, width: lineWidth, glyphs };
  });
  return { lines: pageLines, glyphCount: revealAt.length, timeline: { revealAt, holds } };
}

/**
 * Lays atoms out into pages for a box. Always returns at least one page; text
 * that needs more than `box.maxLines` lines continues on further pages.
 */
export function layoutAtoms(atoms: readonly Atom[], box: TextBox, measurer: Measurer): Page[] {
  const lines = breakLines(atoms, box.width, measurer);
  const pages: Page[] = [];
  for (let start = 0; start < lines.length || pages.length === 0; start += box.maxLines) {
    pages.push(buildPage(lines.slice(start, start + box.maxLines), box));
  }
  return pages;
}
