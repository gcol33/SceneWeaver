import { Blob, Face, Font } from 'harfbuzzjs';

export class FontFileError extends Error {}

/**
 * Horizontal format-0 pairs in legacy TrueType faces. The compact WASM
 * shaper handles GPOS. Legacy pairs split the advance across the two cells
 * and move the second outline by its share as well.
 */
function legacyPairs(face: Face): Map<number, number> {
  const pairs = new Map<number, number>();
  const bytes = face.referenceTable('kern');
  if (!bytes || face.referenceTable('GPOS')) return pairs;
  const table = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (table.getUint16(0) !== 0) throw new FontFileError('Unsupported kerning table');
  let offset = 4;
  for (let i = 0; i < table.getUint16(2); i++) {
    if (table.getUint16(offset + 4) !== 1) throw new FontFileError('Expected horizontal kerning pairs');
    const count = table.getUint16(offset + 6);
    for (let j = 0; j < count; j++) {
      const row = offset + 14 + j * 6;
      const key = table.getUint32(row);
      pairs.set(key, (pairs.get(key) ?? 0) + table.getInt16(row + 4) / 2);
    }
    offset += table.getUint16(offset + 2);
  }
  return pairs;
}

export function readFontFile(bytes: Uint8Array) {
  const face = new Face(new Blob(new Uint8Array(bytes).buffer));
  const ranges: number[] = [];
  for (const cp of face.collectUnicodes()) {
    if (ranges.at(-1) === cp - 1) ranges[ranges.length - 1] = cp;
    else ranges.push(cp, cp);
  }
  if (!ranges.length) throw new FontFileError('Font has no character map');
  const font = new Font(face);
  const { ascender, descender } = font.hExtents();
  return { ranges, font, pairs: legacyPairs(face), unitsPerEm: face.upem, ascender, descender: -descender };
}

export function rangesContain(ranges: readonly number[], codePoint: number): boolean {
  let low = 0;
  let high = ranges.length / 2 - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (codePoint < (ranges[mid * 2] as number)) high = mid - 1;
    else if (codePoint > (ranges[mid * 2 + 1] as number)) low = mid + 1;
    else return true;
  }
  return false;
}
