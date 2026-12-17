import type { Atom } from './segment.ts';
import type { TextStyle } from './style.ts';

/** Which code points each font family can draw. Built from the font files. */
export interface FontCoverage {
  covers(family: string, codePoint: number): boolean;
}

/** A character none of the declared fonts can draw. */
export class MissingGlyphError extends Error {
  readonly char: string;
  readonly codePoint: number;
  readonly families: readonly string[];

  constructor(char: string, codePoint: number, families: readonly string[]) {
    const hex = codePoint.toString(16).toUpperCase().padStart(4, '0');
    super(`No font of ${families.map((family) => `"${family}"`).join(', ')} has a glyph for "${char}" (U+${hex})`);
    this.name = 'MissingGlyphError';
    this.char = char;
    this.codePoint = codePoint;
    this.families = families;
  }
}

/** Joiners and variation selectors: they shape their neighbours and need no glyph of their own. */
function needsNoGlyph(codePoint: number): boolean {
  return (
    codePoint === 0x200c ||
    codePoint === 0x200d ||
    codePoint === 0x2060 ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
  );
}

/** The first code point of a grapheme that a family cannot draw, or null when it draws all of it. */
function firstUncovered(char: string, family: string, coverage: FontCoverage): number | null {
  for (const part of char) {
    const codePoint = part.codePointAt(0) as number;
    if (!needsNoGlyph(codePoint) && !coverage.covers(family, codePoint)) return codePoint;
  }
  return null;
}

/**
 * Gives every glyph and space the font that draws it: its style's own family
 * when that family has the whole grapheme, otherwise the first of the
 * fallback families that has. The style of each atom then names exactly one
 * family that is known to contain the glyph, so the browser never substitutes
 * a font of its own.
 */
export function assignFonts(atoms: readonly Atom[], fallbackFamilies: readonly string[], coverage: FontCoverage): Atom[] {
  const restyled = new Map<TextStyle, Map<string, TextStyle>>();
  const withFamily = (style: TextStyle, family: string): TextStyle => {
    if (family === style.family) return style;
    let byFamily = restyled.get(style);
    if (byFamily === undefined) {
      byFamily = new Map();
      restyled.set(style, byFamily);
    }
    let result = byFamily.get(family);
    if (result === undefined) {
      result = Object.freeze({ ...style, family });
      byFamily.set(family, result);
    }
    return result;
  };

  return atoms.map((atom) => {
    if (atom.kind === 'break') return atom;
    const families = [atom.style.family, ...fallbackFamilies];
    const family = families.find((candidate) => firstUncovered(atom.char, candidate, coverage) === null);
    if (family === undefined) {
      const missing = firstUncovered(atom.char, atom.style.family, coverage) as number;
      throw new MissingGlyphError(String.fromCodePoint(missing), missing, families);
    }
    const style = withFamily(atom.style, family);
    return style === atom.style ? atom : { ...atom, style };
  });
}
