import { describe, expect, it } from 'vitest';
import { Clock } from '../../src/clock/clock.ts';

describe('Clock', () => {
  it('passes each advance to its listeners with the new time', () => {
    const clock = new Clock();
    const seen: Array<[number, number]> = [];
    clock.subscribe((dt, now) => seen.push([dt, now]));
    clock.advance(16);
    clock.advance(4);
    expect(seen).toEqual([[16, 16], [4, 20]]);
    expect(clock.nowMs).toBe(20);
  });

  it('ignores real time while paused but still steps', () => {
    const clock = new Clock();
    const seen: number[] = [];
    clock.subscribe((dt) => seen.push(dt));
    clock.pause();
    clock.advance(16);
    expect(clock.nowMs).toBe(0);
    clock.step(10);
    expect(clock.nowMs).toBe(10);
    clock.resume();
    clock.advance(5);
    expect(seen).toEqual([10, 5]);
  });

  it('stops calling a listener after it unsubscribes', () => {
    const clock = new Clock();
    let calls = 0;
    const unsubscribe = clock.subscribe(() => calls++);
    clock.step(1);
    unsubscribe();
    clock.step(1);
    expect(calls).toBe(1);
  });

  it('refuses to run backwards', () => {
    expect(() => new Clock().step(-1)).toThrow(RangeError);
    expect(() => new Clock().step(Number.NaN)).toThrow(RangeError);
  });
});
