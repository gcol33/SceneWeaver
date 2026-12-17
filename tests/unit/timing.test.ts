import { expect, it } from 'vitest';
import { COUNTDOWN, gradeAt, markerPosition, START_DELAY, timingMessage } from '../../src/modules/battle/timing.ts';

it('uses a sinusoidal marker and commits the current position at the end of the countdown', () => {
  expect(markerPosition(0)).toBe(0);
  expect(markerPosition(START_DELAY)).toBe(50);
  expect(markerPosition(START_DELAY + 575)).toBe(100);
  expect(markerPosition(START_DELAY + 1725)).toBe(0);
  expect(markerPosition(20000)).toBe(markerPosition(START_DELAY + COUNTDOWN));
});

it('narrows the defensive windows while preserving the four grades', () => {
  expect([60, 75, 90, 91].map(target => gradeAt(START_DELAY, target, 1))).toEqual([2, 1, 0, -1]);
  expect([57, 65, 75, 80].map(target => gradeAt(START_DELAY, target, 0.7))).toEqual([2, 1, 0, -1]);
  expect(timingMessage(2, true)).toBe('PARRY! Reflect 1d5!');
});
