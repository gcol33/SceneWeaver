import { Buffer, shape } from 'harfbuzzjs';
import type { readFontFile } from '../font/font-file.ts';
import type { FontSource } from '../theme/theme.ts';
import { fontShorthand, type TextStyle } from './style.ts';

export interface Cluster {
  readonly char: string;
  readonly advance: number;
  /** Outlines in font units relative to the cluster origin. */
  readonly ink: readonly { path: string; x: number; y: number }[];
  readonly scale: number;
  readonly baseline: number;
}

export interface Measurer {
  shape(style: TextStyle, text: string): readonly Cluster[];
}

export function cachedShape(run: Measurer['shape']): Measurer {
  const cache = new Map<string, readonly Cluster[]>();
  return {
    shape(style, text) {
      const key = fontShorthand(style) + text;
      let clusters = cache.get(key);
      if (!clusters) {
        clusters = run(style, text);
        cache.set(key, clusters);
      }
      return clusters;
    },
  };
}

type Positioned = Required<ReturnType<Buffer['getGlyphInfosAndPositions']>[number]>;
type File = ReturnType<typeof readFontFile>;

export class FontBook {
  readonly #faces = new Map<string, { source: FontSource; file: File; paths: Map<number, string> }[]>();
  readonly #buffer = new Buffer();

  add(source: FontSource, file: File): void {
    const faces = this.#faces.get(source.family) ?? [];
    faces.push({ source, file, paths: new Map() });
    this.#faces.set(source.family, faces);
  }

  readonly measurer = cachedShape((style, text) => {
    const distance = (source: FontSource) =>
      Math.abs(source.weight - style.weight) + (source.italic === style.italic ? 0 : 1000);
    const faces = this.#faces.get(style.family);
    if (!faces) throw new Error('Unloaded font ' + style.family);
    const { file, paths } = faces.reduce((a, b) => distance(a.source) <= distance(b.source) ? a : b);
    const scale = style.sizePx / file.unitsPerEm;
    const baseline = (file.ascender - file.descender) * scale / 2;
    const buffer = this.#buffer;
    buffer.reset();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    shape(file.font, buffer);
    const glyphs = buffer.getGlyphInfosAndPositions() as Positioned[];
    for (let j = 1; j < glyphs.length; j++) {
      const left = (glyphs[j - 1] as Positioned);
      const right = (glyphs[j] as Positioned);
      const half = file.pairs.get(left.codepoint * 65536 + right.codepoint);
      if (half !== undefined) {
        left.xAdvance += half;
        right.xAdvance += half;
        right.xOffset += half;
      }
    }
    const clusters: Cluster[] = [];
    let i = 0;
    while (i < glyphs.length) {
      const start = (glyphs[i] as Positioned).cluster;
      const ink = [];
      let pen = 0;
      while (glyphs[i]?.cluster === start) {
        const g = (glyphs[i++] as Positioned);
        let path = paths.get(g.codepoint);
        if (path === undefined) {
          path = file.font.glyphToPath(g.codepoint);
          paths.set(g.codepoint, path);
        }
        if (path) ink.push({ path, x: pen + g.xOffset, y: g.yOffset });
        pen += g.xAdvance;
      }
      clusters.push({ char: text.slice(start, glyphs[i]?.cluster), advance: pen * scale, ink, scale, baseline });
    }
    return clusters;
  });
}
