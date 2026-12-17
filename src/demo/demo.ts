import type { Clock } from '../clock/clock.ts';
import { applyThemeColors } from '../render/theme-colors.ts';
import { TextSlotView } from '../render/text-slot-view.ts';
import { slotTextBox } from '../stage/geometry.ts';
import type { Stage } from '../stage/stage.ts';
import {
  REVEAL_START,
  completeReveal,
  isRevealComplete,
  layoutFixedText,
  layoutText,
  releaseHold,
  tickReveal,
  type Measurer,
  type Page,
  type RevealState,
} from '../text/index.ts';
import { loadFonts } from '../theme/fonts.ts';
import { markupContext, type Theme } from '../theme/theme.ts';
import { DEMO_SLOTS, type DemoSlots } from './layout.ts';

export interface SceneText {
  readonly id: string;
  readonly blocks: readonly string[];
}

/** Half period of the cursor blink. */
const CURSOR_BLINK_MS = 400;

/**
 * Plays the text blocks of a story in the story slot, under a switchable
 * theme. Stands in for the state machine of the full engine: it owns which
 * block and page are shown and how far the reveal has come.
 */
export class Demo {
  readonly #stage: Stage;
  readonly #measurer: Measurer;
  readonly #scenes: readonly SceneText[];
  readonly #themes: readonly Theme[];
  #theme: Theme;
  #slots: DemoSlots;
  #storyView!: TextSlotView;
  #logView!: TextSlotView;
  #sceneIndex = 0;
  #blockIndex = 0;
  #pageIndex = 0;
  #pages: Page[] = [];
  #reveal: RevealState = REVEAL_START;
  #themeRequests = 0;

  private constructor(stage: Stage, clock: Clock, measurer: Measurer, scenes: readonly SceneText[], themes: readonly Theme[], theme: Theme) {
    this.#stage = stage;
    this.#measurer = measurer;
    this.#scenes = scenes.filter((scene) => scene.blocks.length > 0);
    this.#themes = themes;
    this.#theme = theme;
    this.#slots = DEMO_SLOTS[stage.orientation];
    this.#build();
    stage.onOrientationChange(() => {
      this.#slots = DEMO_SLOTS[stage.orientation];
      this.#build();
    });
    clock.subscribe((dtMs, nowMs) => this.#tick(dtMs, nowMs));
    stage.element.addEventListener('click', () => this.advance());
    window.addEventListener('keydown', (event) => this.#onKey(event));
  }

  /** Loads the first theme's fonts, then builds the demo. */
  static async start(stage: Stage, clock: Clock, measurer: Measurer, scenes: readonly SceneText[], themes: readonly Theme[], themeId: string): Promise<Demo> {
    const theme = themes.find((candidate) => candidate.id === themeId);
    if (theme === undefined) throw new Error(`Unknown theme "${themeId}"`);
    await loadFonts(theme.fonts);
    return new Demo(stage, clock, measurer, scenes, themes, theme);
  }

  get themeId(): string {
    return this.#theme.id;
  }

  get themeIds(): string[] {
    return this.#themes.map((theme) => theme.id);
  }

  /** Ids of the scenes that have text, in play order. */
  get sceneIds(): string[] {
    return this.#scenes.map((scene) => scene.id);
  }

  /** Number of text blocks of each scene that has any. */
  get blockCounts(): number[] {
    return this.#scenes.map((scene) => scene.blocks.length);
  }

  get slots(): DemoSlots {
    return this.#slots;
  }

  /** The laid-out pages of the block on screen. */
  get pages(): readonly Page[] {
    return this.#pages;
  }

  get position(): { scene: number; block: number; page: number } {
    return { scene: this.#sceneIndex, block: this.#blockIndex, page: this.#pageIndex };
  }

  get reveal(): RevealState {
    return this.#reveal;
  }

  /**
   * Switches theme. Nothing on screen changes until the new fonts are loaded;
   * a switch overtaken by a later one is dropped.
   */
  async setTheme(themeId: string): Promise<void> {
    const theme = this.#themes.find((candidate) => candidate.id === themeId);
    if (theme === undefined) throw new Error(`Unknown theme "${themeId}"`);
    const request = ++this.#themeRequests;
    await loadFonts(theme.fonts);
    if (request !== this.#themeRequests) return;
    this.#theme = theme;
    this.#build();
  }

  /** Shows a block from its first page with nothing revealed. */
  showBlock(sceneIndex: number, blockIndex: number): void {
    const source = this.#scenes[sceneIndex]?.blocks[blockIndex];
    if (source === undefined) throw new RangeError(`No block ${blockIndex} in scene ${sceneIndex}`);
    this.#sceneIndex = sceneIndex;
    this.#blockIndex = blockIndex;
    this.showText(source);
  }

  /** Shows arbitrary markup in the story slot from its first page with nothing revealed. */
  showText(source: string): void {
    const context = markupContext(this.#theme, this.#theme.story, this.#theme.colors.text);
    this.#pages = layoutText(source, context, slotTextBox(this.#slots.story), this.#measurer);
    this.#showPage(0);
  }

  /**
   * The player's one input: finish the reveal if it is running, otherwise go
   * to the next page, block or scene.
   */
  advance(): void {
    const page = this.#currentPage();
    if (this.#reveal.held) {
      this.#reveal = releaseHold(this.#reveal);
    } else if (!isRevealComplete(page.timeline, this.#reveal)) {
      this.#reveal = completeReveal(page.timeline);
      this.#storyView.reveal(this.#reveal.count);
    } else if (this.#pageIndex + 1 < this.#pages.length) {
      this.#showPage(this.#pageIndex + 1);
    } else {
      this.#stepBlock(1);
    }
  }

  #currentPage(): Page {
    return this.#pages[this.#pageIndex] as Page;
  }

  #stepBlock(direction: 1 | -1): void {
    let scene = this.#sceneIndex;
    let block = this.#blockIndex + direction;
    const count = this.#scenes.length;
    if (block < 0) {
      scene = (scene + count - 1) % count;
      block = (this.#scenes[scene] as SceneText).blocks.length - 1;
    } else if (block >= (this.#scenes[scene] as SceneText).blocks.length) {
      scene = (scene + 1) % count;
      block = 0;
    }
    this.showBlock(scene, block);
  }

  #stepScene(direction: 1 | -1): void {
    const count = this.#scenes.length;
    this.showBlock((this.#sceneIndex + count + direction) % count, 0);
  }

  #showPage(pageIndex: number): void {
    this.#pageIndex = pageIndex;
    this.#reveal = REVEAL_START;
    this.#storyView.show(this.#currentPage());
    this.#storyView.setCursorLit(true);
    this.#showLog();
  }

  #showLog(): void {
    const scene = this.#scenes[this.#sceneIndex] as SceneText;
    const source =
      `${scene.id.replace(/[\\{}*]/g, '\\$&')}\n` +
      `Scene ${this.#sceneIndex + 1}/${this.#scenes.length} - ` +
      `Block ${this.#blockIndex + 1}/${scene.blocks.length} - ` +
      `Page ${this.#pageIndex + 1}/${this.#pages.length}`;
    const context = markupContext(this.#theme, this.#theme.ui, this.#theme.colors.dimText);
    const page = layoutFixedText(source, context, slotTextBox(this.#slots.log), this.#measurer);
    this.#logView.show(page);
    this.#logView.reveal(page.glyphCount);
  }

  /** Rebuilds every view for the current theme and orientation and restarts the block. */
  #build(): void {
    const root = this.#stage.element;
    root.replaceChildren();
    applyThemeColors(root, this.#theme);
    this.#logView = new TextSlotView(root, this.#slots.log, { name: 'log', cursor: false });
    this.#storyView = new TextSlotView(root, this.#slots.story, { name: 'story', cursor: true });

    const labelContext = markupContext(this.#theme, this.#theme.ui, this.#theme.colors.text);
    this.#themes.forEach((theme, i) => {
      const slot = this.#slots.themeButtons[i];
      if (slot === undefined) throw new Error(`No button slot for theme ${theme.id}`);
      const view = new TextSlotView(root, slot, { name: `theme-${theme.id}`, cursor: false });
      const label = layoutFixedText(theme.name, labelContext, slotTextBox(slot), this.#measurer);
      view.show(label);
      view.reveal(label.glyphCount);
      view.element.setAttribute('role', 'button');
      view.element.setAttribute('aria-pressed', String(theme === this.#theme));
      view.element.tabIndex = 0;
      view.element.addEventListener('click', (event) => {
        event.stopPropagation();
        void this.setTheme(theme.id);
      });
    });
    this.showBlock(this.#sceneIndex, this.#blockIndex);
  }

  #tick(dtMs: number, nowMs: number): void {
    const page = this.#currentPage();
    const next = tickReveal(page.timeline, this.#reveal, dtMs);
    if (next.count !== this.#reveal.count) this.#storyView.reveal(next.count);
    this.#reveal = next;
    const revealing = !next.held && !isRevealComplete(page.timeline, next);
    this.#storyView.setCursorLit(revealing || Math.floor(nowMs / CURSOR_BLINK_MS) % 2 === 0);
  }

  #onKey(event: KeyboardEvent): void {
    const target = event.target;
    switch (event.key) {
      case 'Enter':
      case ' ':
        if (target instanceof HTMLElement && target.getAttribute('role') === 'button') target.click();
        else this.advance();
        break;
      case 'ArrowRight':
        this.#stepBlock(1);
        break;
      case 'ArrowLeft':
        this.#stepBlock(-1);
        break;
      case 'PageDown':
        this.#stepScene(1);
        break;
      case 'PageUp':
        this.#stepScene(-1);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
