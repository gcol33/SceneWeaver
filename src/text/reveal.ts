import type { RevealTimeline } from './layout.ts';

/** How much of a page is visible. Plain data; advanced only by the functions below. */
export interface RevealState {
  /** Position on the page's reveal timeline. */
  readonly timeMs: number;
  /** Number of glyphs visible: those with `revealIndex < count`. */
  readonly count: number;
  /** Number of holds the player has already released. */
  readonly holdsReleased: number;
  /** The reveal is stopped at a hold and waits for `releaseHold`. */
  readonly held: boolean;
}

export const REVEAL_START: RevealState = Object.freeze({ timeMs: 0, count: 0, holdsReleased: 0, held: false });

/** Number of entries of a sorted array that are `<= value`. */
function countAtOrBelow(sorted: readonly number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((sorted[mid] as number) <= value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Advances a reveal by `dtMs`. Time does not pass while the reveal is held. */
export function tickReveal(timeline: RevealTimeline, state: RevealState, dtMs: number): RevealState {
  if (state.held) return state;
  const timeMs = state.timeMs + dtMs;
  const hold = timeline.holds[state.holdsReleased];
  if (hold !== undefined && timeMs >= hold.atMs) {
    return { timeMs: hold.atMs, count: hold.index, holdsReleased: state.holdsReleased, held: true };
  }
  return { timeMs, count: countAtOrBelow(timeline.revealAt, timeMs), holdsReleased: state.holdsReleased, held: false };
}

/** Lets a held reveal continue past its current hold. */
export function releaseHold(state: RevealState): RevealState {
  if (!state.held) return state;
  return { ...state, holdsReleased: state.holdsReleased + 1, held: false };
}

/** The state in which every glyph of the page is visible. */
export function completeReveal(timeline: RevealTimeline): RevealState {
  return {
    timeMs: timeline.revealAt.at(-1) ?? 0,
    count: timeline.revealAt.length,
    holdsReleased: timeline.holds.length,
    held: false,
  };
}

export function isRevealComplete(timeline: RevealTimeline, state: RevealState): boolean {
  return state.count >= timeline.revealAt.length;
}
