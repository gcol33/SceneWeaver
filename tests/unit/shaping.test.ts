import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readFontFile } from '../../src/font/font-file.ts';
import { FontBook } from '../../src/text/measure.ts';
import { layoutFixedText } from '../../src/text/index.ts';
import { BASE, CONTEXT } from './helpers.ts';

function shape(family: string, text: string) {
  const book = new FontBook();
  const url = 'public/fonts/' + family + '-Regular.ttf';
  book.add({ ...BASE, family, url }, readFontFile(readFileSync(url)));
  return book.measurer.shape({ ...BASE, family, sizePx: 40 }, text);
}

it('splits legacy kerning between advances and positions the second outline', () => {
  const [y, o] = shape('Righteous', 'Yo');
  expect(y?.advance).toBe((1270 - 20.5) * 40 / 2048);
  expect(o?.advance).toBe((1186 - 20.5) * 40 / 2048);
  expect(o?.ink[0]?.x).toBe(-20.5);
});

it('forms real ligatures and retains the original label', () => {
  const office = shape('PressStart2P', 'office');
  expect(office.map(c => c.char)).toEqual(['o', 'f', 'fi', 'c', 'e']);
  expect(office[2]?.ink).toHaveLength(1);
  expect(office[2]?.ink[0]?.path).not.toEqual(office[1]?.ink[0]?.path);
});

it('preserves a hold inside a potential ligature', () => {
  const book = new FontBook();
  const url = 'public/fonts/PressStart2P-Regular.ttf';
  book.add({ ...BASE, url }, readFontFile(readFileSync(url)));
  const page = layoutFixedText('f{w}i', CONTEXT, { width: 100, maxLines: 1, lineHeight: 20, align: 'start' }, book.measurer);
  expect(page.glyphCount).toBe(2);
  expect(page.timeline.holds).toEqual([{ index: 1, atMs: 20 }]);
});

it('realizes GPOS pair adjustments and unkerned total advances independently', () => {
  const together = shape('Orbitron', 'Yo');
  const apart = ['Y', 'o'].flatMap(c => shape('Orbitron', c));
  expect(together[0]?.advance).toBeLessThan(apart[0]?.advance as number);
});
