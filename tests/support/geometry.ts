import { expect } from 'vitest';
import type { TextSlot } from '../../src/stage/geometry.ts';

export function expectSeparate(groups: TextSlot[][]) {
  for (const group of groups) {
    for (const [i, a] of group.entries()) for (const b of group.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
        JSON.stringify({ a, b })).toBe(true);
    }
  }
}

