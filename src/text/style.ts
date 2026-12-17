/**
 * A fully resolved text style. Measurement and drawing both read this one
 * object, so a glyph can never be measured under one font and drawn under another.
 */
export interface TextStyle {
  readonly family: string;
  readonly sizePx: number;
  readonly weight: number;
  readonly italic: boolean;
  readonly color: string;
  /** Name of the theme keyword class this text belongs to, if any. */
  readonly keyword: string | null;
}

const shorthandCache = new WeakMap<TextStyle, string>();

/**
 * CSS `font` shorthand of a style. The canvas measurer and the DOM renderer
 * both set exactly this string. It names one family and no fallback list: a
 * theme font that failed to load must not be silently replaced during layout.
 */
export function fontShorthand(style: TextStyle): string {
  let shorthand = shorthandCache.get(style);
  if (shorthand === undefined) {
    const slant = style.italic ? 'italic ' : '';
    shorthand = `${slant}${style.weight} ${style.sizePx}px "${style.family}"`;
    shorthandCache.set(style, shorthand);
  }
  return shorthand;
}
