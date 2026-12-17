/** What the in-page audit is asked to play. */
export interface AuditRequest {
  /**
   * `story`: every text block of the story, each from its first page.
   * `path`: a new game played by taking these choices in order, auditing each
   * page on the way. A list of strings: these markup sources.
   */
  readonly what: 'story' | { readonly path: readonly number[] } | readonly string[];
  /** Clock step per frame in milliseconds. */
  readonly frameMs: number;
  readonly shapingTolerance: number;
}

export interface AuditReport {
  readonly messages: number;
  readonly blocks: number;
  readonly pages: number;
  readonly frames: number;
  readonly glyphs: number;
  /** Glyph rectangles read and compared, summed over all frames. */
  readonly rectChecks: number;
  readonly failures: string[];
  /** Words compared with the browser's own shaped text. */
  readonly words: number;
  /** Largest distance, in stage pixels, between a glyph and its place in the browser's shaped word. */
  readonly maxShapingDistance: number;
  readonly truncated: boolean;
  /** Keys of the pages a path audited. */
  readonly auditedPages: string[];
  /** Scenes that were on screen along a path, in order. */
  readonly scenes: string[];
  /** Where a path ended. */
  readonly end: { readonly scene: string; readonly phase: string; readonly pendingModule: string | null } | null;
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
 * - a glyph is not where the browser puts it when it shapes the glyph's word
 *   as one piece of text in the same font;
 * - any glyph rectangle, the slot or its text area changes between frames;
 * - the lines on the first frame differ from the lines on the last;
 * - the visible glyphs are not exactly the first `reveal.count` ones, or that
 *   count ever decreases.
 *
 * Self-contained: it is serialised into the page and can use no imports.
 */
export function auditInPage(request: AuditRequest): AuditReport {
  const handle = window.sceneweaver;
  if (handle === undefined) throw new Error('The game is not running');
  const { clock, stage, game } = handle;
  clock.pause();

  const MAX_FAILURES = 25;
  /** Screen pixels. Browsers place boxes on a grid of 1/64 or 1/60 px before the stage transform. */
  const TOLERANCE = 0.05;
  const SETTLE_FRAMES = 3;

  const failures: string[] = [];
  const auditedPages: string[] = [];
  const scenes: string[] = [];
  let truncated = false;
  let messages = 0;
  let blocks = 0;
  let pages = 0;
  let frames = 0;
  let glyphs = 0;
  let rectChecks = 0;
  let words = 0;
  let maxShapingDistance = 0;

  const fail = (where: string, message: string): void => {
    if (failures.length < MAX_FAILURES) failures.push(`${where}: ${message}`);
    else truncated = true;
  };

  const rectOf = (element: Element): [number, number, number, number] => {
    const rect = element.getBoundingClientRect();
    return [rect.left, rect.top, rect.width, rect.height];
  };
  const sameRect = (a: readonly number[], b: readonly number[]): boolean =>
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= TOLERANCE;
  const revealOf = (): { count: number; held: boolean } => game.state.run.reveal;
  function settlePrompts() {
    for (let i = 0; i < 10; i++) {
      const panel = document.querySelector<HTMLElement>('.sw-prompt:not([hidden])');
      if (!panel) return;
      const marker = panel.querySelector<HTMLElement>('.sw-timing i');
      if (marker) {
        const target = Number(marker.dataset.target);
        const zone = Number(marker.dataset.zone);
        for (let frame = 0; frame < 250; frame++) {
          clock.step(10);
          const distance = Math.abs(parseFloat(marker.style.left) - target) / zone;
          if (frame >= 30 && distance > 25 && distance < 40) break;
        }
        panel.click();
      } else if (panel.querySelector('button')) {
        panel.querySelectorAll('button')[1]?.click();
      } else {
        clock.step(2100);
        panel.click();
      }
    }
    throw new Error('Unresolved player prompt');
  }
  const advance = (): void => game.dispatch({ type: 'advance' });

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

  const shaped = document.createElement('span');
  shaped.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;';
  document.body.append(shaped);
  const shapedRange = document.createRange();

  /**
   * Compares a word (glyphs of one style, adjacent on one line) with the
   * same word shaped by the browser as one text node.
   */
  const checkWord = (where: string, word: readonly { readonly char: string; readonly x: number }[], font: string): void => {
    const tolerance = request.shapingTolerance;
    if (word.length < 2) return;
    words++;
    shaped.style.font = font;
    const zoom = 32;
    shaped.style.fontSize = String(parseFloat(shaped.style.fontSize) * zoom) + 'px';
    shaped.textContent = word.map((glyph) => glyph.char).join('');
    const node = shaped.firstChild as Text;
    const origin = word[0] as (typeof word)[number];
    let offset = 0;
    let nativeOrigin = 0;
    word.forEach((glyph, i) => {
      shapedRange.setStart(node, offset);
      shapedRange.setEnd(node, offset + glyph.char.length);
      offset += glyph.char.length;
      const rect = shapedRange.getBoundingClientRect();
      // A glyph kerned by more than its own advance ends left of where it starts.
      const next = word[i + 1];
      const left = (next !== undefined && next.x < glyph.x ? rect.right : rect.left) / zoom;
      if (i === 0) nativeOrigin = left;
      const distance = Math.abs(left - nativeOrigin - (glyph.x - origin.x));
      maxShapingDistance = Math.max(maxShapingDistance, distance);
      if (distance > tolerance) {
        fail(where, `"${glyph.char}" in "${shaped.textContent}": the engine puts it ${glyph.x - origin.x} after the word start, the browser's shaped word ${left - nativeOrigin}`);
      }
    });
  };

  /** Audits the story page on screen from its first frame to its full reveal. */
  const auditPage = (where: string, log?: number): void => {
    const page = log === undefined ? game.model.page : game.logPages[log];
    const slot = log === undefined ? game.layout.story : game.layout.log[log];
    const name = log === undefined ? 'story' : 'log-' + log;
    const slotElement = stage.element.querySelector<HTMLElement>('[data-slot="' + name + '"]');
    const textElement = slotElement?.querySelector<HTMLElement>('.sw-slot-text');
    if (!page || !slot || !slotElement || !textElement) throw new Error(where + ': missing page or slot');
    if (slotElement.dataset.shown !== 'true') fail(where, name + ' hidden');
    if (log !== undefined) messages++;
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
      const paths = [...element.querySelectorAll('path')];
      if (paths.length !== glyph.cluster.ink.length || paths.some((p, k) => p.getAttribute('d') !== glyph.cluster.ink[k]?.path)) {
        fail(where, name + ': outline differs from shaped glyph');
      }
      if (glyph.revealIndex !== i) fail(where, `${name}: reveal index ${glyph.revealIndex}`);
      const wantLeft = offsetX + scale * (slot.x + slot.paddingX + glyph.x);
      const wantTop = offsetY + scale * (slot.y + slot.paddingY + y);
      if (!near(left, wantLeft) || !near(top, wantTop)) {
        fail(where, `${name}: drawn at (${left}, ${top}), engine computed (${wantLeft}, ${wantTop})`);
      }
      if (!near(width, scale * Math.abs(glyph.w)) || !near(height, scale * lineHeight)) {
        fail(where, `${name}: drawn ${width}x${height}, engine computed ${scale * Math.abs(glyph.w)}x${scale * lineHeight}`);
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
    for (const line of page.lines) {
      let word: (typeof line.glyphs)[number][] = [];
      for (const glyph of line.glyphs) {
        const before = word.at(-1);
        if (before !== undefined && (glyph.char.trim() === '' || glyph.style !== before.style)) {
          checkWord(where, word, (elements[before.revealIndex] as HTMLElement).style.font);
          word = [];
        }
        if (glyph.char.trim() !== '') word.push(glyph);
      }
      const last = word.at(-1);
      if (last !== undefined) checkWord(where, word, (elements[last.revealIndex] as HTMLElement).style.font);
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
      const revealed = log === undefined ? revealOf().count : count;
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
    if (log !== undefined) {
      for (let frame = 1; frame <= SETTLE_FRAMES; frame++) {
        clock.step(request.frameMs);
        checkFrame(frame);
      }
      return;
    }
    if (revealOf().count !== 0) fail(where, `first frame already shows ${revealOf().count} glyphs`);

    let frame = 0;
    let previousCount = 0;
    const frameLimit = count * 4 + 600;
    while (revealOf().count < count && frame < frameLimit) {
      clock.step(request.frameMs);
      frame++;
      if (revealOf().held) advance();
      if (revealOf().count < previousCount) fail(where, `frame ${frame}: reveal went back to ${revealOf().count}`);
      previousCount = revealOf().count;
      checkFrame(frame);
    }
    if (revealOf().count < count) fail(where, `reveal did not finish within ${frameLimit} frames`);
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

  /** Shows text blocks as a visit of a scene and audits every page of one of them. */
  const auditBlock = (sceneId: string, sources: readonly string[], block: number, where: string): void => {
    game.load(game.previewState(sceneId, sources, block));
    blocks++;
    const pageCount = game.context.pages(sources[block] as string).length;
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      if (game.state.run.page !== pageIndex) {
        fail(where, `expected page ${pageIndex}, the game shows ${game.state.run.page}`);
        return;
      }
      auditPage(`${where} page ${pageIndex + 1}/${pageCount}`);
      if (pageIndex + 1 < pageCount) advance();
    }
  };

  /** Each visit starts a fresh audit, including visits after Play again. */
  const readText = (): void => {
    const STEP_LIMIT = 10_000;
    for (let step = 0; step < STEP_LIMIT && game.state.run.phase === 'text'; step++) {
      const key = `${stage.orientation}|${game.model.pageKey}`;
      if (revealOf().count === 0) {
        auditedPages.push(key);
        const { scene, block, page } = game.state.run;
        auditPage(`scene ${scene} block ${block} page ${page}`);
      }
      const sceneBefore = game.state.run.scene;
      advance();
      settlePrompts();
      if (game.state.run.scene !== sceneBefore) scenes.push(game.state.run.scene);
    }
    if (game.state.run.phase === 'text') throw new Error(`Text of scene ${game.state.run.scene} did not end`);
  };

  let end: AuditReport['end'] = null;
  const { story } = game.context;
  if (request.what === 'story') {
    for (const scene of Object.values(story.scenes)) {
      scene.variants.forEach((variant, v) => {
        variant.forEach((_, block) => auditBlock(scene.id, variant, block, `scene ${scene.id} variant ${v} block ${block}`));
      });
      scene.flavors.forEach((flavor, i) => auditBlock(scene.id, [flavor.text], 0, `scene ${scene.id} flavour ${i}`));
    }
  } else if (Array.isArray(request.what)) {
    (request.what as readonly string[]).forEach((source, i) => auditBlock(story.start, [source], 0, `text ${i}`));
  } else {
    // The clock ran between page load and now; show the first block from its start again.
    game.load(game.state);
    const visit = (): void => {
      scenes.push(game.state.run.scene);
      readText();
      game.model.screen?.log.forEach((value, i) => {
        if (value) auditPage(game.state.run.scene + ' log ' + i + ': ' + value, i);
      });
    };
    visit();
    for (const index of (request.what as { path: readonly number[] }).path) {
      const prefix = game.model.screen ? 'control' : 'choice';
      const button = stage.element.querySelector<HTMLElement>(`[data-slot="${prefix}-${index}"]`);
      if (button === null || button.dataset.shown !== 'true') {
        fail(`scene ${game.state.run.scene}`, `choice ${index} is not on offer in phase ${game.state.run.phase}`);
        break;
      }
      button.click();
      settlePrompts();
      visit();
    }
    const { scene, phase, pending } = game.state.run;
    end = { scene, phase, pendingModule: pending?.module ?? null };
  }

  shaped.remove();
  return { messages, blocks, pages, frames, glyphs, rectChecks, failures, words, maxShapingDistance, truncated, auditedPages, scenes, end };
}
