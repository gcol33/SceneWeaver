import type { FontSource } from './theme.ts';

import { FontBook } from '../text/measure.ts';
import { readFontFile } from '../font/font-file.ts';
import { diskFonts } from 'virtual:sceneweaver/game';

export const book = new FontBook();
const loading = new Map<string, Promise<void>>();

function faceKey(source: FontSource): string {
  return `${source.family}|${source.weight}|${source.italic ? 'italic' : 'normal'}|${source.url}`;
}

async function loadFace(source: FontSource): Promise<void> {
  const bytes = location.protocol === 'file:'
    ? Uint8Array.from(atob(diskFonts[source.url] as string), c => c.charCodeAt(0)).buffer
    : await (await fetch(source.url)).arrayBuffer();
  book.add(source, readFontFile(new Uint8Array(bytes)));
  const face = new FontFace(source.family, bytes, {
    weight: String(source.weight),
    style: source.italic ? 'italic' : 'normal',
  });
  await face.load();
  document.fonts.add(face);
}

/**
 * Loads font files and resolves once every one of them can be measured and
 * drawn. Text layout must not start before this resolves. A file that fails to
 * load rejects; there is no substitute font.
 */
export function loadFonts(sources: readonly FontSource[]): Promise<void> {
  return Promise.all(
    sources.map((source) => {
      const key = faceKey(source);
      let pending = loading.get(key);
      if (pending === undefined) {
        pending = loadFace(source);
        loading.set(key, pending);
      }
      return pending;
    }),
  ).then(() => undefined);
}
