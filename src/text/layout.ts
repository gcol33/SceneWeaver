import type { Cluster, Measurer } from './measure.ts';
import type { Atom } from './segment.ts';
import type { TextStyle } from './style.ts';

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
  readonly cluster: Cluster;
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
  readonly cluster: Cluster;
  readonly x: number;
  readonly w: number;
  readonly delayMs: number;
  readonly hold: boolean;
}

const FIT_SLACK = 0.001;

/** Preserve kerning across timing tags. Split only clusters that would swallow a timing event. */
function timedClusters(atoms: readonly Atom[], measurer: Measurer): readonly Cluster[] {
  const first = atoms[0] as Atom;
  const clusters = measurer.shape(first.style, atoms.map(a => a.char).join(''));
  if (clusters.length === atoms.length) return clusters;
  let index = 0;
  for (const cluster of clusters) {
    let length = (atoms[index++] as Atom).char.length;
    while (length < cluster.char.length) {
      const atom = atoms[index] as Atom;
      if (atom.delayMs || atom.hold || atom.cps !== atoms[index - 1]?.cps) {
        return [...timedClusters(atoms.slice(0, index), measurer), ...timedClusters(atoms.slice(index), measurer)];
      }
      length += atom.char.length;
      index++;
    }
  }
  return clusters;
}

function shapeWord(word: readonly Atom[], measurer: Measurer): Placed[] {
  const placed: Placed[] = [];
  let x = 0;
  let i = 0;
  while (i < word.length) {
    const first = (word[i] as Atom);
    let end = i + 1;
    while (end < word.length) {
      const next = (word[end] as Atom);
      if (next.style !== first.style) break;
      end++;
    }
    for (const cluster of timedClusters(word.slice(i, end), measurer)) {
      const atom = (word[i] as Atom);
      placed.push({ atom: { ...atom, char: cluster.char }, cluster, x, w: cluster.advance, delayMs: atom.delayMs, hold: atom.hold });
      x += cluster.advance;
      let remaining = cluster.char.length;
      do { remaining -= (word[i++] as Atom).char.length; } while (remaining > 0);
    }
  }
  return placed;
}

function extent(run: Placed[]): number {
  const last = run.at(-1);
  return last ? last.x + last.w : 0;
}

/** Shape both sides of a break separately so pairs cannot kern across lines. */
function breakLines(atoms: readonly Atom[], width: number, measurer: Measurer): Placed[][] {
  const lines: Placed[][] = [];
  let line: Placed[] = [];
  let space: Atom | undefined;
  let delay = 0;
  let hold = false;
  const carry = (atom: Atom) => {
    delay += atom.delayMs;
    hold ||= atom.hold;
  };
  const endLine = () => {
    if (space) carry(space);
    space = undefined;
    lines.push(line);
    line = [];
  };
  const append = (run: Placed[]) => {
    const x = extent(line);
    for (const p of run) {
      line.push({ ...p, x: x + p.x, delayMs: p.delayMs + delay, hold: p.hold || hold });
      delay = 0;
      hold = false;
    }
  };
  let i = 0;
  while (i < atoms.length) {
    const atom = (atoms[i] as Atom);
    if (atom.kind === 'break') {
      carry(atom);
      endLine();
      i++;
    } else if (atom.kind === 'space') {
      space = atom;
      i++;
    } else {
      let end = i + 1;
      while (atoms[end]?.kind === 'glyph') end++;
      const lead = space ? shapeWord([space], measurer) : [];
      const available = width - extent(line) - extent(lead) + FIT_SLACK;
      const fits = (cut: number) => extent(shapeWord(atoms.slice(i, cut), measurer)) <= available;
      let cut = end;
      while (cut > i && ((cut < end && !(atoms[cut] as Atom).breakBefore) || !fits(cut))) cut--;
      if (cut === i) {
        if (line.length) {
          endLine();
          continue;
        }
        cut++;
        while (cut < end && fits(cut + 1)) cut++;
      }
      append(lead);
      space = undefined;
      append(shapeWord(atoms.slice(i, cut), measurer));
      if (cut < end) endLine();
      i = cut;
    }
  }
  if (line.length) lines.push(line);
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
      return { cluster: placed.cluster, x: offset + placed.x, w: placed.w, char: placed.atom.char, style: placed.atom.style, revealIndex };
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
