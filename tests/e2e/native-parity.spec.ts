import { expect, test } from '@playwright/test';
import { openGame } from './game.ts';
import { THEME_IDS } from './matrix.ts';

interface ParityReport {
  readonly compared: number;
  readonly lines: number;
  readonly identical: number;
  /** Blocks where the engine ended a line one word before the browser would, within the kerning margin. */
  readonly earlierWithinMargin: string[];
  readonly failures: string[];
}

/**
 * Runs inside the page. Lays every plain paragraph of the story out a second
 * time as an ordinary paragraph that the browser wraps on its own, in the
 * story font and box width, and compares the browser's line breaks with the
 * engine's. The engine draws each character on its own, so the paragraph is
 * set without ligatures too.
 *
 * The engine does not kern a word against the space beside it, the browser
 * does, so the engine may end a line one word earlier when the browser's
 * line would end within a kerning distance of the box edge.
 * Every other difference is a failure, as is an engine line that the browser
 * measures wider than the box.
 */
function compareWithNativeLayout(): ParityReport {
  const handle = window.sceneweaver;
  if (handle === undefined) throw new Error('The game is not running');
  const { clock, stage, game } = handle;
  clock.pause();

  const slot = game.layout.story;
  const boxWidth = slot.width - 2 * slot.paddingX;
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const paragraph = document.createElement('div');
  const probe = document.createElement('span');
  document.body.append(paragraph, probe);

  let compared = 0;
  let lines = 0;
  let identical = 0;
  const earlierWithinMargin: string[] = [];
  const failures: string[] = [];

  const { story } = game.context;
  // A paragraph break inside a block is a forced line end; each paragraph wraps on its own.
  const paragraphs = Object.values(story.scenes).flatMap((scene) =>
    [...scene.variants.flat(), ...scene.flavors.map((flavor) => flavor.text)].flatMap((block, b) =>
      block.split('\n').map((text, p) => ({ scene: scene.id, text, where: `scene ${scene.id} text ${b} paragraph ${p}` })),
    ),
  );
  for (const { scene, text, where } of paragraphs) {
    {
      game.load(game.previewState(scene, [text], 0));
      const engineLines = game.context.pages(text).flatMap((page) => page.lines.map((line) => line.glyphs));
      const firstGlyph = engineLines[0]?.[0];
      // Styled runs would need the same markup in the paragraph; the corpus has a handful.
      if (firstGlyph === undefined || engineLines.some((line) => line.some((glyph) => glyph.style !== firstGlyph.style))) continue;
      compared++;
      lines += engineLines.length;

      const glyphElement = stage.element.querySelector<HTMLElement>('[data-slot="story"] .sw-glyph');
      if (glyphElement === null) throw new Error('No glyph on the stage');
      const font = glyphElement.style.font;
      const kerningMargin = firstGlyph.style.sizePx * 0.3;
      const lineTexts = engineLines.map((line) => line.map((glyph) => glyph.char).join(''));

      // The font shorthand resets the variants, so ligatures are switched off after it.
      probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;';
      probe.style.font = font;
      probe.style.fontVariantLigatures = 'none';
      const nativeWidth = (text: string): number => {
        probe.textContent = text;
        return probe.getBoundingClientRect().width;
      };
      lineTexts.forEach((text, i) => {
        const width = nativeWidth(text);
        if (width > boxWidth + 0.02) failures.push(`${where} line ${i}: browser measures ${width}, box is ${boxWidth}`);
      });

      const source = lineTexts.join('\n');
      const engineLineOf: number[] = [];
      lineTexts.forEach((text, i) => {
        for (const { segment } of segmenter.segment(text)) if (segment !== ' ') engineLineOf.push(i);
      });

      // The paragraph gets the words separated by single spaces, so only the
      // browser decides where its lines end.
      const flowing = lineTexts.join(' ');
      paragraph.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;width:${boxWidth}px;white-space:normal;overflow-wrap:break-word;`;
      paragraph.style.font = font;
      paragraph.style.lineHeight = `${(slot.height - 2 * slot.paddingY) / slot.lines}px`;
      paragraph.style.fontVariantLigatures = 'none';
      paragraph.textContent = flowing;
      const node = paragraph.firstChild as Text;
      const range = document.createRange();
      const nativeLineOf: number[] = [];
      let line = -1;
      let top = Number.NEGATIVE_INFINITY;
      for (const { segment, index } of segmenter.segment(flowing)) {
        if (segment === ' ') continue;
        range.setStart(node, index);
        range.setEnd(node, index + segment.length);
        const rect = range.getClientRects()[0];
        if (rect === undefined) continue;
        if (Math.abs(rect.top - top) > 1) {
          line++;
          top = rect.top;
        }
        nativeLineOf.push(line);
      }

      const forced = source.length !== flowing.length;
      if (forced) throw new Error(`${where}: line texts changed length`);
      let k = 0;
      while (k < engineLineOf.length && engineLineOf[k] === nativeLineOf[k]) k++;
      if (k === engineLineOf.length && nativeLineOf.length === engineLineOf.length) {
        identical++;
        continue;
      }
      const lineIndex = engineLineOf[k] as number;
      const candidate = `${lineTexts[lineIndex - 1]} ${(lineTexts[lineIndex] as string).split(' ')[0]}`;
      const candidateWidth = nativeWidth(candidate);
      const engineEarlier = nativeLineOf[k] === lineIndex - 1;
      if (engineEarlier && candidateWidth <= boxWidth && boxWidth - candidateWidth < kerningMargin) {
        earlierWithinMargin.push(`${where}: "${candidate.slice(-24)}" is ${candidateWidth} of ${boxWidth}`);
      } else {
        failures.push(`${where}: breaks differ at glyph ${k}, engine line ${lineIndex}, browser line ${nativeLineOf[k]}; "${candidate.slice(-24)}" is ${candidateWidth} of ${boxWidth}`);
      }
    }
  }

  paragraph.remove();
  probe.remove();
  return { compared, lines, identical, earlierWithinMargin, failures };
}

for (const theme of THEME_IDS) {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    test(`${theme} ${viewport.width}x${viewport.height}: engine line breaks agree with the browser's own paragraph layout`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await openGame(page, { theme });
      const report = await page.evaluate(compareWithNativeLayout);
      testInfo.annotations.push({
        type: 'parity',
        description: `${report.identical}/${report.compared} paragraphs identical, ${report.earlierWithinMargin.length} earlier within kerning margin, ${report.lines} lines`,
      });
      console.log(`parity ${theme} ${viewport.width}x${viewport.height}: ${report.identical}/${report.compared} identical, ${report.earlierWithinMargin.length} earlier within margin, ${report.lines} lines`);
      expect(report.failures).toEqual([]);
      expect(report.compared).toBeGreaterThan(300);
      expect(report.identical + report.earlierWithinMargin.length).toBe(report.compared);
    });
  }
}
