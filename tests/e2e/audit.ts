/** What the in-page audit is asked to play. */
export interface AuditRequest {
  /** `blocks`: every text block of the fixture. `texts`: the given markup sources. */
  readonly texts: readonly string[] | 'blocks';
  /** Clock step per frame in milliseconds. */
  readonly frameMs: number;
}

export interface AuditReport {
  readonly blocks: number;
  readonly pages: number;
  readonly frames: number;
  readonly glyphs: number;
  /** Glyph rectangles read and compared, summed over all frames. */
  readonly rectChecks: number;
  readonly failures: string[];
  readonly truncated: boolean;
}

/**
 * Runs inside the page. Plays text in the story slot one clock step at a time
 * and, on every frame, reads the rectangle of every glyph from the browser.
 *
 * Reports a failure when
 * - the glyphs the browser drew are not the engine's page (count, characters);
 * - a glyph's rectangle is not where the engine computed it, or its line is
 *   not the engine's line;
 * - a glyph lies outside the text area of its slot;
 * - any glyph rectangle, the slot or its text area changes between frames;
 * - the lines on the first frame differ from the lines on the last;
 * - the visible glyphs are not exactly the first `reveal.count` ones, or that
 *   count ever decreases.
 *
 * Self-contained: it is serialised into the page and can use no imports.
 */
export function auditInPage(request: AuditRequest): AuditReport {
  const handle = window.sceneweaver;
  if (handle === undefined) throw new Error('Demo is not running');
  const { clock, stage, demo } = handle;
  clock.pause();

  const MAX_FAILURES = 25;
  /** Screen pixels. Blink places boxes on a 1/64 px grid before the stage transform. */
  const TOLERANCE = 0.05;
  const SETTLE_FRAMES = 3;

  const failures: string[] = [];
  let truncated = false;
  let blocks = 0;
  let pages = 0;
  let frames = 0;
  let glyphs = 0;
  let rectChecks = 0;

  const fail = (where: string, message: string): void => {
    if (failures.length < MAX_FAILURES) failures.push(`${where}: ${message}`);
    else truncated = true;
  };

  const slotElement = stage.element.querySelector<HTMLElement>('[data-slot="story"]');
  const textElement = slotElement?.querySelector<HTMLElement>('.sw-slot-text');
  if (slotElement === null || slotElement === undefined || textElement === null || textElement === undefined) {
    throw new Error('Story slot is not on the stage');
  }

  const rectOf = (element: Element): [number, number, number, number] => {
    const rect = element.getBoundingClientRect();
    return [rect.left, rect.top, rect.width, rect.height];
  };
  const sameRect = (a: readonly number[], b: readonly number[]): boolean =>
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= TOLERANCE;

  /** Line number of each glyph, from the tops the browser reports. */
  const linesFromTops = (rects: Float64Array, count: number): number[] => {
    const lines: number[] = [];
    let line = -1;
    let top = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const glyphTop = rects[i * 4 + 1] as number;
      if (Math.abs(glyphTop - top) > TOLERANCE) {
        line++;
        top = glyphTop;
      }
      lines.push(line);
    }
    return lines;
  };

  const auditPage = (where: string): void => {
    const page = demo.pages[demo.position.page];
    if (page === undefined) throw new Error(`${where}: no page`);
    const slot = demo.slots.story;
    const { scale, offsetX, offsetY } = stage.fit;
    const lineHeight = (slot.height - 2 * slot.paddingY) / slot.lines;
    const elements = [...textElement.querySelectorAll<HTMLElement>('.sw-glyph')];
    const expected = page.lines.flatMap((line, row) => line.glyphs.map((glyph) => ({ glyph, row, y: line.y })));
    pages++;
    glyphs += expected.length;

    if (elements.length !== expected.length || expected.length !== page.glyphCount) {
      fail(where, `browser has ${elements.length} glyphs, engine page has ${expected.length} (glyphCount ${page.glyphCount})`);
      return;
    }
    if (page.lines.length > slot.lines) fail(where, `page has ${page.lines.length} lines, slot holds ${slot.lines}`);

    const count = elements.length;
    const first = new Float64Array(count * 4);
    const slotRect = rectOf(slotElement);
    const textRect = rectOf(textElement);
    const textRight = textRect[0] + textRect[2];
    const textBottom = textRect[1] + textRect[3];

    // First frame: nothing revealed yet, every glyph already placed.
    for (let i = 0; i < count; i++) {
      const element = elements[i] as HTMLElement;
      const { glyph, y } = expected[i] as (typeof expected)[number];
      const [left, top, width, height] = rectOf(element);
      first.set([left, top, width, height], i * 4);
      rectChecks++;
      const name = `glyph ${i} "${glyph.char}"`;
      if (element.textContent !== glyph.char) fail(where, `${name}: browser draws "${element.textContent}"`);
      if (glyph.revealIndex !== i) fail(where, `${name}: reveal index ${glyph.revealIndex}`);
      const wantLeft = offsetX + scale * (slot.x + slot.paddingX + glyph.x);
      const wantTop = offsetY + scale * (slot.y + slot.paddingY + y);
      if (!near(left, wantLeft) || !near(top, wantTop)) {
        fail(where, `${name}: drawn at (${left}, ${top}), engine computed (${wantLeft}, ${wantTop})`);
      }
      if (!near(width, scale * glyph.w) || !near(height, scale * lineHeight)) {
        fail(where, `${name}: drawn ${width}x${height}, engine computed ${scale * glyph.w}x${scale * lineHeight}`);
      }
      if (
        left < textRect[0] - TOLERANCE ||
        top < textRect[1] - TOLERANCE ||
        left + width > textRight + TOLERANCE ||
        top + height > textBottom + TOLERANCE
      ) {
        fail(where, `${name}: rect (${left}, ${top}, ${width}, ${height}) leaves text area (${textRect.join(', ')})`);
      }
    }
    // Blank lines hold no glyph, so engine rows are compared by rank.
    const rows = [...new Set(expected.map((entry) => entry.row))];
    const engineLines = expected.map((entry) => rows.indexOf(entry.row));
    const firstLines = linesFromTops(first, count);
    if (firstLines.join() !== engineLines.join()) fail(where, 'browser line of some glyph differs from the engine line');

    /** Glyphs already reported as moved; each is reported at its first move only. */
    const moved = new Set<number>();
    const checkFrame = (frame: number): void => {
      frames++;
      const revealed = demo.reveal.count;
      for (let i = 0; i < count; i++) {
        const element = elements[i] as HTMLElement;
        const rect = element.getBoundingClientRect();
        rectChecks++;
        const base = i * 4;
        if (
          !moved.has(i) &&
          (rect.left !== first[base] ||
            rect.top !== first[base + 1] ||
            rect.width !== first[base + 2] ||
            rect.height !== first[base + 3])
        ) {
          moved.add(i);
          fail(where, `frame ${frame}: glyph ${i} moved from (${first.slice(base, base + 4).join(', ')}) to (${rectOf(element).join(', ')})`);
        }
        const visible = getComputedStyle(element).visibility === 'visible';
        if (visible !== i < revealed) {
          fail(where, `frame ${frame}: glyph ${i} is ${visible ? 'visible' : 'hidden'} with ${revealed} revealed`);
        }
      }
      if (!sameRect(rectOf(slotElement), slotRect)) fail(where, `frame ${frame}: slot changed size or position`);
      if (!sameRect(rectOf(textElement), textRect)) fail(where, `frame ${frame}: text area changed size or position`);
    };

    checkFrame(0);
    if (demo.reveal.count !== 0) fail(where, `first frame already shows ${demo.reveal.count} glyphs`);

    let frame = 0;
    let previousCount = 0;
    const frameLimit = count * 4 + 600;
    while (demo.reveal.count < count && frame < frameLimit) {
      clock.step(request.frameMs);
      frame++;
      if (demo.reveal.held) demo.advance();
      if (demo.reveal.count < previousCount) fail(where, `frame ${frame}: reveal went back to ${demo.reveal.count}`);
      previousCount = demo.reveal.count;
      checkFrame(frame);
    }
    if (demo.reveal.count < count) fail(where, `reveal did not finish within ${frameLimit} frames`);
    for (let settle = 0; settle < SETTLE_FRAMES; settle++) {
      clock.step(request.frameMs * 20);
      frame++;
      checkFrame(frame);
    }

    const last = new Float64Array(count * 4);
    elements.forEach((element, i) => last.set(rectOf(element), i * 4));
    if (linesFromTops(last, count).join() !== firstLines.join()) {
      fail(where, 'line breaks of the fully revealed page differ from the first frame');
    }
  };

  const auditShownText = (where: string): void => {
    blocks++;
    const pageCount = demo.pages.length;
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      if (demo.position.page !== pageIndex) {
        fail(where, `expected page ${pageIndex}, demo shows ${demo.position.page}`);
        return;
      }
      auditPage(`${where} page ${pageIndex + 1}/${pageCount}`);
      if (pageIndex + 1 < pageCount) demo.advance();
    }
  };

  if (request.texts === 'blocks') {
    demo.blockCounts.forEach((blockCount, scene) => {
      for (let block = 0; block < blockCount; block++) {
        demo.showBlock(scene, block);
        auditShownText(`scene ${scene} block ${block}`);
      }
    });
  } else {
    request.texts.forEach((source, i) => {
      demo.showText(source);
      auditShownText(`text ${i}`);
    });
  }

  return { blocks, pages, frames, glyphs, rectChecks, failures, truncated };
}
