/**
 * Reads what the engine needs from a TrueType or OpenType font file: which
 * code points it has glyphs for, and its vertical metrics.
 */

export interface FontFileInfo {
  /** Covered code points as sorted, inclusive, non-adjacent ranges: [start0, end0, start1, end1, …]. */
  readonly ranges: number[];
  readonly unitsPerEm: number;
  /** Distance from the baseline to the top of the line, in font units. */
  readonly ascender: number;
  /** Distance from the baseline to the bottom of the line, in font units, positive downwards. */
  readonly descender: number;
}

export class FontFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FontFileError';
  }
}

const SFNT_TRUETYPE = 0x00010000;
const SFNT_OPENTYPE = 0x4f54544f;
const SFNT_TRUE = 0x74727565;

function tag(view: DataView, offset: number): string {
  return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
}

function tableOffsets(view: DataView): Map<string, number> {
  const version = view.getUint32(0);
  if (version !== SFNT_TRUETYPE && version !== SFNT_OPENTYPE && version !== SFNT_TRUE) {
    throw new FontFileError('Not a TrueType or OpenType font file (WOFF and collections are not supported)');
  }
  const count = view.getUint16(4);
  const tables = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    tables.set(tag(view, record), view.getUint32(record + 8));
  }
  return tables;
}

function requireTable(tables: Map<string, number>, name: string): number {
  const offset = tables.get(name);
  if (offset === undefined) throw new FontFileError(`Font has no "${name}" table`);
  return offset;
}

/** Preference of a cmap subtable: full Unicode before the basic plane; 0 = not Unicode. */
function subtableRank(platform: number, encoding: number): number {
  if (platform === 3 && encoding === 10) return 4;
  if (platform === 0 && (encoding === 4 || encoding === 6)) return 3;
  if (platform === 3 && encoding === 1) return 2;
  if (platform === 0) return 1;
  return 0;
}

function readFormat4(view: DataView, at: number, add: (codePoint: number) => void): void {
  const segCount = view.getUint16(at + 6) / 2;
  const ends = at + 14;
  const starts = ends + segCount * 2 + 2;
  const deltas = starts + segCount * 2;
  const rangeOffsets = deltas + segCount * 2;
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(ends + i * 2);
    const start = view.getUint16(starts + i * 2);
    const delta = view.getUint16(deltas + i * 2);
    const rangeOffset = view.getUint16(rangeOffsets + i * 2);
    for (let codePoint = start; codePoint <= end && codePoint < 0xffff; codePoint++) {
      let glyph: number;
      if (rangeOffset === 0) {
        glyph = (codePoint + delta) & 0xffff;
      } else {
        const raw = view.getUint16(rangeOffsets + i * 2 + rangeOffset + (codePoint - start) * 2);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      if (glyph !== 0) add(codePoint);
    }
  }
}

function readFormat12(view: DataView, at: number, add: (codePoint: number) => void): void {
  const groups = view.getUint32(at + 12);
  for (let i = 0; i < groups; i++) {
    const group = at + 16 + i * 12;
    const start = view.getUint32(group);
    const end = view.getUint32(group + 4);
    const startGlyph = view.getUint32(group + 8);
    for (let codePoint = start; codePoint <= end; codePoint++) {
      if (startGlyph + (codePoint - start) !== 0) add(codePoint);
    }
  }
}

function readFormat6(view: DataView, at: number, add: (codePoint: number) => void): void {
  const first = view.getUint16(at + 6);
  const count = view.getUint16(at + 8);
  for (let i = 0; i < count; i++) {
    if (view.getUint16(at + 10 + i * 2) !== 0) add(first + i);
  }
}

function readFormat0(view: DataView, at: number, add: (codePoint: number) => void): void {
  for (let codePoint = 0; codePoint < 256; codePoint++) {
    if (view.getUint8(at + 6 + codePoint) !== 0) add(codePoint);
  }
}

const SUBTABLE_READERS: Readonly<Record<number, (view: DataView, at: number, add: (codePoint: number) => void) => void>> = {
  0: readFormat0,
  4: readFormat4,
  6: readFormat6,
  12: readFormat12,
};

function readCoverage(view: DataView, cmap: number): number[] {
  const count = view.getUint16(cmap + 2);
  let best: { rank: number; offset: number } | null = null;
  for (let i = 0; i < count; i++) {
    const record = cmap + 4 + i * 8;
    const rank = subtableRank(view.getUint16(record), view.getUint16(record + 2));
    const offset = cmap + view.getUint32(record + 4);
    if (rank > 0 && SUBTABLE_READERS[view.getUint16(offset)] !== undefined && (best === null || rank > best.rank)) {
      best = { rank, offset };
    }
  }
  if (best === null) throw new FontFileError('Font has no Unicode character map in a supported format (0, 4, 6, 12)');

  const codePoints: number[] = [];
  const read = SUBTABLE_READERS[view.getUint16(best.offset)] as (typeof SUBTABLE_READERS)[number];
  read(view, best.offset, (codePoint) => codePoints.push(codePoint));
  codePoints.sort((a, b) => a - b);

  const ranges: number[] = [];
  for (const codePoint of codePoints) {
    const last = ranges.length - 1;
    if (last >= 0 && codePoint <= (ranges[last] as number) + 1) ranges[last] = Math.max(ranges[last] as number, codePoint);
    else ranges.push(codePoint, codePoint);
  }
  return ranges;
}

export function readFontFile(bytes: Uint8Array): FontFileInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    const tables = tableOffsets(view);
    const head = requireTable(tables, 'head');
    const hhea = requireTable(tables, 'hhea');
    return {
      ranges: readCoverage(view, requireTable(tables, 'cmap')),
      unitsPerEm: view.getUint16(head + 18),
      ascender: view.getInt16(hhea + 4),
      descender: -view.getInt16(hhea + 6),
    };
  } catch (error) {
    // A read past the end of the bytes: a table points outside the file.
    if (error instanceof RangeError) throw new FontFileError('Font file is incomplete: a table lies outside the file');
    throw error;
  }
}

/** Whether sorted inclusive ranges contain a code point. */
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
