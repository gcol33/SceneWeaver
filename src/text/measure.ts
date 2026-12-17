/** Advance width of a string under a CSS font shorthand, in pixels. */
export interface Measurer {
  width(font: string, text: string): number;
}

/** Wraps a raw width function with a cache keyed by (font, text). */
export function createCachedMeasurer(measure: (font: string, text: string) => number): Measurer {
  const byFont = new Map<string, Map<string, number>>();
  return {
    width(font, text) {
      let widths = byFont.get(font);
      if (widths === undefined) {
        widths = new Map();
        byFont.set(font, widths);
      }
      let width = widths.get(text);
      if (width === undefined) {
        width = measure(font, text);
        widths.set(text, width);
      }
      return width;
    },
  };
}

/**
 * Measures with `canvas.measureText`, which shapes text with the same font
 * machinery the browser draws with but never touches page layout. The canvas
 * is an element that is never attached to the document; every browser engine
 * has it, which is not true of `OffscreenCanvas`.
 *
 * The fonts named in the shorthand must be loaded before the first call:
 * widths are cached and a late font would leave stale entries.
 */
export function createCanvasMeasurer(): Measurer {
  const context = document.createElement('canvas').getContext('2d');
  if (context === null) throw new Error('2D canvas context is unavailable');
  let currentFont = '';
  return createCachedMeasurer((font, text) => {
    if (font !== currentFont) {
      context.font = font;
      currentFont = font;
    }
    return context.measureText(text).width;
  });
}
