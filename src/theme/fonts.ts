import type { FontSource } from './theme.ts';

import { FontBook } from '../text/measure.ts';
import { readFontFile } from '../font/font-file.ts';
import { diskFonts } from 'virtual:sceneweaver/game';

export const book = new FontBook();
const loading = new Map<string, ReturnType<typeof loadFace>>();

function faceKey(source: FontSource): string {
  return `${source.family}|${source.weight}|${source.italic ? 'italic' : 'normal'}|${source.url}`;
}

async function loadFace(source: FontSource) {
  const bytes = location.protocol === 'file:'
    ? Uint8Array.from(atob(diskFonts[source.url] as string), c => c.charCodeAt(0)).buffer
    : await (await fetch(source.url)).arrayBuffer();
  const file = readFontFile(new Uint8Array(bytes));
  const face = new FontFace(source.family, bytes, {
    weight: String(source.weight),
    style: source.italic ? 'italic' : 'normal',
  });
  return { source, file, face: await face.load() };
}

function cachedFace(source: FontSource) {
  const key = faceKey(source);
  let pending = loading.get(key);
  if (pending === undefined) {
    pending = loadFace(source);
    loading.set(key, pending);
  }
  return pending;
}

/** Register the complete set in theme order so font precedence is independent of download timing. */
export async function loadFonts(sources: readonly FontSource[]): Promise<void> {
  const faces = await Promise.all(sources.map(cachedFace));
  for (const { source, file, face } of faces) {
    if (document.fonts.has(face)) continue;
    book.add(source, file);
    document.fonts.add(face);
  }
}
