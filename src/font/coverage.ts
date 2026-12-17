import type { FontCoverage } from '../text/font-chain.ts';
import { rangesContain } from './font-file.ts';

/** Covered code-point ranges of each font file, keyed by the file's URL as themes name it. */
export type FontCoverageData = Readonly<Record<string, readonly number[]>>;

export interface FontFace {
  readonly family: string;
  readonly url: string;
}

/**
 * Coverage of font families from the coverage of their files. A family covers
 * a code point only when every one of its faces does, because bold or italic
 * text of the family must be drawable too.
 */
export function createFontCoverage(faces: readonly FontFace[], data: FontCoverageData): FontCoverage {
  const byFamily = new Map<string, (readonly number[])[]>();
  for (const face of faces) {
    const ranges = data[face.url];
    if (ranges === undefined) throw new Error(`No coverage data for font file "${face.url}"`);
    const list = byFamily.get(face.family) ?? [];
    if (!list.includes(ranges)) list.push(ranges);
    byFamily.set(face.family, list);
  }
  return {
    covers(family, codePoint) {
      const faceRanges = byFamily.get(family);
      if (faceRanges === undefined) throw new Error(`Font family "${family}" is not declared by any theme`);
      return faceRanges.every((ranges) => rangesContain(ranges, codePoint));
    },
  };
}
