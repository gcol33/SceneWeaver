import { describe, expect, it } from 'vitest';
import {
  REVEAL_START,
  completeReveal,
  isRevealComplete,
  releaseHold,
  tickReveal,
  type RevealState,
  type RevealTimeline,
} from '../../src/text/index.ts';

const PLAIN: RevealTimeline = { revealAt: [20, 40, 60, 80], holds: [] };
const HELD: RevealTimeline = { revealAt: [20, 40, 60, 80], holds: [{ index: 2, atMs: 40 }] };

function run(timeline: RevealTimeline, steps: number[], from: RevealState = REVEAL_START): RevealState {
  return steps.reduce((state, dt) => tickReveal(timeline, state, dt), from);
}

describe('tickReveal', () => {
  it('shows nothing at the start', () => {
    expect(REVEAL_START.count).toBe(0);
  });

  it('shows a glyph once its time is reached', () => {
    expect(run(PLAIN, [19]).count).toBe(0);
    expect(run(PLAIN, [20]).count).toBe(1);
    expect(run(PLAIN, [59.9]).count).toBe(2);
  });

  it('gives the same count for one long step and many short ones', () => {
    expect(run(PLAIN, [50]).count).toBe(run(PLAIN, [10, 10, 10, 10, 10]).count);
  });

  it('never decreases and ends complete', () => {
    let state = REVEAL_START;
    let previous = 0;
    for (let i = 0; i < 20; i++) {
      state = tickReveal(PLAIN, state, 7);
      expect(state.count).toBeGreaterThanOrEqual(previous);
      previous = state.count;
    }
    expect(isRevealComplete(PLAIN, state)).toBe(true);
    expect(state.count).toBe(4);
  });

  it('stops at a hold and lets no time pass until released', () => {
    const held = run(HELD, [1000]);
    expect(held).toEqual({ timeMs: 40, count: 2, holdsReleased: 0, held: true });
    expect(run(HELD, [500, 500], held)).toEqual(held);
    const released = releaseHold(held);
    expect(released.held).toBe(false);
    expect(run(HELD, [19], released).count).toBe(2);
    expect(run(HELD, [20], released).count).toBe(3);
    expect(run(HELD, [1000], released).count).toBe(4);
  });

  it('leaves a running reveal unchanged when there is nothing to release', () => {
    const state = run(PLAIN, [30]);
    expect(releaseHold(state)).toBe(state);
  });
});

describe('completeReveal', () => {
  it('shows every glyph and passes every hold', () => {
    const state = completeReveal(HELD);
    expect(state).toEqual({ timeMs: 80, count: 4, holdsReleased: 1, held: false });
    expect(isRevealComplete(HELD, state)).toBe(true);
    expect(tickReveal(HELD, state, 100).count).toBe(4);
  });

  it('is complete at once for an empty page', () => {
    const empty: RevealTimeline = { revealAt: [], holds: [] };
    expect(isRevealComplete(empty, REVEAL_START)).toBe(true);
    expect(completeReveal(empty).count).toBe(0);
  });
});
