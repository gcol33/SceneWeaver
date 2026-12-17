import { slotTextBox, type TextSlot } from '../stage/geometry.ts';
import { fontShorthand, type Glyph, type Page } from '../text/index.ts';

interface Caret {
  readonly x: number;
  readonly y: number;
  readonly sizePx: number;
}

/**
 * Draws finished pages into one fixed slot of the stage.
 *
 * `show` builds every glyph of a page, hidden, at its computed position.
 * `reveal` only switches visibility. The cursor is an overlay moved by a
 * transform. Nothing here measures text or lets the browser place it.
 */
export class TextSlotView {
  readonly element: HTMLElement;
  readonly #text: HTMLElement;
  readonly #cursor: HTMLElement | null;
  readonly #lineHeight: number;
  #glyphElements: HTMLElement[] = [];
  /** Caret position for each visible count, 0 to glyphCount. */
  #carets: Caret[] = [];
  #count = 0;
  #page: Page = { lines: [], glyphCount: 0, timeline: { revealAt: [], holds: [] } };

  get page(): Page {
    return this.#page;
  }

  constructor(parent: HTMLElement, slot: TextSlot, options: { name: string; cursor: boolean }) {
    const box = slotTextBox(slot);
    this.#lineHeight = box.lineHeight;

    this.element = document.createElement('div');
    this.element.className = 'sw-slot';
    this.element.dataset.slot = options.name;
    Object.assign(this.element.style, {
      left: `${slot.x}px`,
      top: slot.anchor ? `calc(${100 * slot.anchor.fraction}% + ${slot.anchor.offset}px)` : `${slot.y}px`,
      width: `${slot.width}px`,
      height: `${slot.height}px`,
    });

    this.#text = document.createElement('div');
    this.#text.className = 'sw-slot-text';
    this.#text.setAttribute('aria-hidden', 'true');
    Object.assign(this.#text.style, {
      left: `${slot.paddingX}px`,
      top: `${slot.paddingY}px`,
      width: `${box.width}px`,
      height: `${box.lineHeight * box.maxLines}px`,
    });
    this.element.append(this.#text);

    if (options.cursor) {
      this.#cursor = document.createElement('div');
      this.#cursor.className = 'sw-cursor';
      this.#text.append(this.#cursor);
    } else {
      this.#cursor = null;
    }
    parent.append(this.element);
  }

  /** Replaces the slot's content with a page, all of it hidden. */
  show(page: Page): void {
    this.#page = page;
    for (const line of this.#text.querySelectorAll('.sw-line')) line.remove();
    this.#glyphElements = [];
    this.#carets = [];
    this.#count = 0;

    let label = '';
    for (const line of page.lines) {
      const lineElement = document.createElement('div');
      lineElement.className = 'sw-line';
      lineElement.style.top = `${line.y}px`;
      lineElement.style.height = `${this.#lineHeight}px`;
      for (const glyph of line.glyphs) {
        lineElement.append(this.#createGlyph(glyph));
        if (this.#carets.length === 0) this.#carets.push({ x: glyph.x, y: line.y, sizePx: glyph.style.sizePx });
        this.#carets.push({ x: glyph.x + glyph.w, y: line.y, sizePx: glyph.style.sizePx });
        label += glyph.char;
      }
      label += ' ';
      this.#text.append(lineElement);
    }
    this.element.setAttribute('aria-label', label.trim());
    this.#moveCursor();
  }

  /** Makes the first `count` glyphs of the page visible. */
  reveal(count: number): void {
    const target = Math.max(0, Math.min(count, this.#glyphElements.length));
    for (let i = this.#count; i < target; i++) (this.#glyphElements[i] as HTMLElement).style.visibility = 'visible';
    for (let i = target; i < this.#count; i++) (this.#glyphElements[i] as HTMLElement).style.visibility = 'hidden';
    this.#count = target;
    this.#moveCursor();
  }

  /** Shows or hides the whole slot in place; a hidden slot keeps its box and its page. */
  setShown(shown: boolean): void {
    this.element.dataset.shown = String(shown);
  }

  /** Shows or hides the cursor for its blink phase. */
  setCursorLit(lit: boolean): void {
    if (this.#cursor !== null) this.#cursor.style.opacity = lit ? '1' : '0';
  }

  #createGlyph(glyph: Glyph): HTMLElement {
    const element = document.createElement('span');
    element.className = 'sw-glyph';
    const { ink, scale, baseline } = glyph.cluster;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const title = document.createElementNS(ns, 'title');
    title.textContent = glyph.char;
    svg.append(title);
    svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible;fill:currentColor;pointer-events:none';
    for (const { path, x, y } of ink) {
      const outline = document.createElementNS(ns, 'path');
      outline.setAttribute('d', path);
      const slant = glyph.style.italic ? 'skewX(-12)' : '';
      outline.setAttribute('transform', 'translate(0 ' + (this.#lineHeight / 2 + baseline) + ') ' + slant +
        ' scale(' + scale + ' ' + -scale + ') translate(' + x + ' ' + y + ')');
      svg.append(outline);
    }
    element.append(svg);
    element.style.width = Math.abs(glyph.w) + 'px';
    element.style.height = this.#lineHeight + 'px';
    element.style.font = fontShorthand(glyph.style);
    element.style.lineHeight = `${this.#lineHeight}px`;
    element.style.color = glyph.style.color;
    element.style.left = `${glyph.x}px`;
    if (glyph.style.keyword !== null) element.dataset.keyword = glyph.style.keyword;
    this.#glyphElements.push(element);
    return element;
  }

  #moveCursor(): void {
    if (this.#cursor === null) return;
    const caret = this.#carets[this.#count];
    if (caret === undefined) {
      this.#cursor.style.visibility = 'hidden';
      return;
    }
    const height = caret.sizePx;
    const width = Math.round(caret.sizePx * 0.45);
    this.#cursor.style.visibility = 'visible';
    this.#cursor.style.width = `${width}px`;
    this.#cursor.style.height = `${height}px`;
    this.#cursor.style.transform = `translate(${caret.x + 2}px, ${caret.y + (this.#lineHeight - height) / 2}px)`;
  }
}
