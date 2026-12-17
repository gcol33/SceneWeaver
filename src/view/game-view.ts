import type { Clock } from '../clock/clock.ts';
import type { GameContext } from '../game/context.ts';
import { RuntimeRegistry, type ModuleRuntime } from '../game/context.ts';
import { enterScene } from '../game/flow.ts';
import { newGame, reduce, type GameAction } from '../game/reducer.ts';
import { AUTOSAVE_SLOT, SaveError, type SaveSlots } from '../game/save.ts';
import type { GameState } from '../game/state.ts';
import { TextButton } from '../render/text-button.ts';
import { TextSlotView } from '../render/text-slot-view.ts';
import { applyThemeColors } from '../render/theme-colors.ts';
import { slotTextBox, STAGE_SIZE, type TextSlot } from '../stage/geometry.ts';
import type { Stage } from '../stage/stage.ts';
import type { Sprite, Story } from '../story/types.ts';
import { layoutFixedText, layoutText, type FontCoverage, type Measurer, type Page } from '../text/index.ts';
import { loadFonts } from '../theme/fonts.ts';
import { markupContext, scaledRole, type TextRole, type Theme } from '../theme/theme.ts';
import type { AudioManager } from './audio.ts';
import { combat, inscription } from './combat.ts';
import { playerMenu } from './player-menu.ts';
import { playerEvents } from './events.ts';
import { systemMenu } from './menu.ts';
import { battleFrame, gameLayout, type BattleStyle, HUD_BUTTONS, type GameLayout, type HudButton } from './layout.ts';
import { modulePanels } from './panels.ts';
import { titleLines, HUD_LABELS, LOAD_FAILED_NOTICE } from './strings.ts';
import { viewModel, type ViewModel } from './view-model.ts';

/** Half period of the cursor blink. */
const CURSOR_BLINK_MS = 400;

/** The slot the HUD's save and load buttons use. */
const MANUAL_SLOT = '1';

export interface GameViewOptions {
  readonly stage: Stage;
  readonly clock: Clock;
  readonly measurer: Measurer;
  readonly story: Story;
  readonly modules: readonly ModuleRuntime[];
  readonly themes: readonly Theme[];
  readonly coverage: FontCoverage;
  readonly saves: SaveSlots;
  readonly audio: AudioManager;
  /** URL of a game asset from its path in the story. */
  readonly assetUrl: (asset: string) => string;
}

interface Views {
  readonly combat: ReturnType<typeof combat>;
  readonly banner: ReturnType<typeof inscription>;
  readonly menu: ReturnType<typeof systemMenu>;
  readonly background: HTMLElement;
  readonly sprites: HTMLElement;
  readonly story: TextSlotView;
  readonly caption: TextSlotView;
  readonly endingTitle: TextSlotView;
  readonly notice: TextSlotView;
  readonly choices: readonly TextButton[];
  readonly panels: ReturnType<typeof modulePanels>;
  readonly cards: HTMLElement[];
  readonly hud: Readonly<Record<HudButton, TextButton>>;
}

/**
 * The game screen. It owns the current state, feeds inputs and clock ticks to
 * the reducer, and makes the stage show the view model of the state. It
 * decides nothing about the game: every change of state goes through `reduce`.
 */
export class GameView {
  readonly #options: GameViewOptions;
  readonly #registry: RuntimeRegistry;
  #theme: Theme;
  #layout: GameLayout;
  #style: BattleStyle = 'dnd';
  #menuOpen = false;
  #browser?: ReturnType<typeof playerMenu>;
  #events?: ReturnType<typeof playerEvents>;
  #mode = 'fixed';
  #lines = 3;
  #artMs = 0;
  #resultMs = 0;
  #zoom = false;
  #hidden = false;
  readonly modifiers: NonNullable<GameContext['combat']> = { style: 'dnd' };

  getTextDisplayMode() { return this.#mode; }
  getFixedLines() { return this.#lines; }
  setFixedLines(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > 10) return;
    this.#lines = n;
    this.#layout = this.#measure();
    this.#relayout();
  }
  setTextDisplayMode(mode: string) {
    if (mode !== 'fixed' && mode !== 'expanding') return;
    this.#mode = mode;
    this.#layout = this.#measure();
    this.#relayout();
  }
  setZoom(enabled: boolean) {
    this.#zoom = enabled;
    if (!enabled) this.#views.background.style.transform = '';
    localStorage.setItem('zoom:' + this.#options.story.title, String(enabled));
  }

  visit(scene: string) {
    const before = this.state;
    this.load(this.sceneState(scene));
    this.#events?.changes(before, this.state, { type: 'advance' });
  }
  #context: GameContext;
  #state: GameState;
  #views!: Views;
  #model!: ViewModel;
  #themeRequests = 0;
  /** A message of the screen itself, shown until the next input. */
  #message: string | null = null;
  /** Why the last save could not be loaded, for the console and tests. */
  #lastError: string | null = null;
  /** What is currently drawn, to redraw only what changed. */
  #drawn = { pageKey: '', choices: '', log: '', cards: '', title: '', caption: '', notice: '', background: '', sprites: '', hud: '' };

  private constructor(options: GameViewOptions, theme: Theme, seed: number, resume: boolean) {
    this.#options = options;
    this.#registry = new RuntimeRegistry(options.modules);
    this.#theme = theme;
    this.#layout = this.#measure();
    this.#context = this.#createContext();
    this.#state = this.#initialState(seed, resume);
    this.#build();
    if (options.story.player) {
      this.#zoom = localStorage.getItem('zoom:' + options.story.title) === 'true';
      this.#browser = playerMenu(this, options, () => this.#menu());
      this.#events = playerEvents(options, id => {
        const before = this.state;
        this.load(enterScene(before, id, this.context));
        this.saveTo(AUTOSAVE_SLOT);
        this.#events?.changes(before, this.state, { type: 'advance' });
      });
    }

    options.stage.onLayoutChange(turned => {
      this.#layout = this.#measure();
      if (turned) this.#relayout();
      else {
        this.#drawSprites(this.#model.sprites);
        this.#frameArt();
      }
    });
    options.clock.subscribe((dtMs, nowMs) => {
      if (this.#menuOpen || this.#browser?.dialog.open || this.#events?.tick(dtMs)) return;
      if (options.story.player) {
        if (options.stage.element.hasAttribute('data-result')) {
          this.#resultMs += dtMs;
          if (this.#resultMs >= 2500) {
            this.dispatch({ type: 'module', module: 'battle', input: 'finish' });
            return;
          }
        } else this.#resultMs = 0;
        this.#artMs += dtMs;
        const { background, sprites } = this.#views;
        const fade = Math.min(1, this.#artMs / 400);
        if (this.#artMs - dtMs <= 400) sprites.style.opacity = String(fade);
        if (this.#zoom) background.style.transform = 'scale(' + (1.05 - 0.05 * Math.cos(this.#artMs * Math.PI / 15000)) + ')';
        const duration = this.#model.fadeDuration ?? 400;
        if (this.#artMs - dtMs <= duration) background.style.setProperty('--sw-fade', String(duration === 0 ? 1 : Math.min(1, this.#artMs / duration)));
      }
      this.#views.combat.tick(dtMs);
      this.#apply({ type: 'tick', dtMs });
      this.#views.story.setCursorLit(this.#model.awaitsAdvance && (this.#model.revealing || Math.floor(nowMs / CURSOR_BLINK_MS) % 2 === 0));
    });
    options.stage.element.addEventListener('click', e => {
      if (this.state.run.pending?.module === 'tarot' && this.model.choices[0]) {
        this.#activate(this.model.choices[0].action);
        return;
      }
      if (this.#events && (this.#hidden || (e.target === options.stage.element && this.model.background &&
        !this.model.background.endsWith('black.svg') && this.model.storyBoxVisible && !this.model.revealing))) {
        this.#hidden = !this.#hidden;
        options.stage.element.toggleAttribute('data-art', this.#hidden);
        return;
      }
      this.dispatch({ type: 'advance' });
    });
    window.addEventListener('keydown', (event) => this.#onKey(event));
  }

  /** Loads the theme's fonts, then shows the game: the autosave if `resume` and there is one, else a new game. */
  static async start(options: GameViewOptions, themeId: string, seed: number, resume: boolean): Promise<GameView> {
    const theme = options.themes.find((candidate) => candidate.id === themeId);
    if (theme === undefined) throw new Error(`Unknown theme "${themeId}"`);
    await loadFonts(theme.fonts);
    return new GameView(options, theme, seed, resume);
  }

  get state(): GameState {
    return this.#state;
  }

  get model(): ViewModel {
    return this.#model;
  }

  #measure() {
    const { stage } = this.#options;
    const layout = gameLayout(stage.orientation, this.#style, stage.height);
    if (!this.#options.story.player) return layout;
    const slot = layout.story;
    const lines = this.#mode === 'expanding' ? 8 : Math.max(slot.lines, this.#lines);
    const extra = this.#mode === 'expanding' ? (lines - slot.lines) * 60 : 0;
    return { ...layout, story: { ...slot, lines, height: slot.height + extra, y: slot.y - extra } };
  }

  get layout(): GameLayout {
    const key = this.#views.panels.current.key;
    return key === 'battle' ? this.#layout : { ...this.#layout, ...this.#layout.panels[key] };
  }

  get logPages(): readonly Page[] {
    return this.#views.panels.current.log.map(view => view.page);
  }

  get context(): GameContext {
    return this.#context;
  }

  get themeId(): string {
    return this.#theme.id;
  }

  get lastError(): string | null {
    return this.#lastError;
  }

  /** A player input or any other action. Clears the screen's own message. */
  dispatch(action: GameAction): void {
    this.#options.stage.element.removeAttribute('data-intro');
    this.#options.stage.element.removeAttribute('data-result');
    this.#resultMs = 0;
    this.#views.combat.finish();
    this.#views.hud.save.setPressed(false);
    this.#options.audio.unlock();
    this.#message = null;
    this.#apply(action);
  }

  /** Replaces the state, e.g. with a loaded save. The block on screen starts from its first page. */
  load(state: GameState): void {
    this.#events?.reset();
    this.#state = reduce(state, { type: 'relayout' }, this.#context);
    this.#render(true);
  }

  /** The state of entering a scene from the current one, as a choice leading there would, for previews and tests. */
  sceneState(sceneId: string): GameState {
    return enterScene({ ...this.#state, history: [] }, sceneId, this.#context);
  }

  /** A state that shows the given text blocks as a visit of a scene, for previews and tests. */
  previewState(sceneId: string, blocks: readonly string[], block: number): GameState {
    if (blocks[block] === undefined) throw new Error(`No text block ${block} among the ${blocks.length} given`);
    const entered = enterScene({ ...this.#state, history: [] }, sceneId, { ...this.#context, modules: new RuntimeRegistry([]) });
    return { ...entered, run: { ...entered.run, blocks, block, phase: 'text', pending: null, nextAction: 0 } };
  }

  /**
   * Switches theme. Nothing on screen changes until the new fonts are loaded;
   * a switch overtaken by a later one is dropped.
   */
  async setTheme(themeId: string): Promise<void> {
    const theme = this.#options.themes.find((candidate) => candidate.id === themeId);
    if (theme === undefined) throw new Error(`Unknown theme "${themeId}"`);
    const request = ++this.#themeRequests;
    await loadFonts(theme.fonts);
    if (request !== this.#themeRequests) return;
    this.#theme = theme;
    if (this.#options.story.player) localStorage.setItem('theme:' + this.#options.story.title, themeId);
    this.#relayout();
  }

  saveTo(slot: string): void {
    this.#options.saves.save(slot, this.#state);
  }

  /** Loads a slot. A save that cannot be used leaves the game as it is and shows a message. */
  loadFrom(slot: string): void {
    try {
      const loaded = this.#options.saves.load(slot);
      if (loaded !== null) this.load(loaded);
    } catch (error) {
      if (!(error instanceof SaveError)) throw error;
      this.#lastError = error.message;
      console.error(error.message);
      this.#message = LOAD_FAILED_NOTICE;
      this.#render(false);
    }
  }

  #initialState(seed: number, resume: boolean): GameState {
    if (resume) {
      try {
        const saved = this.#options.saves.load(AUTOSAVE_SLOT);
        if (saved !== null) return reduce(saved, { type: 'relayout' }, this.#context);
      } catch (error) {
        if (!(error instanceof SaveError)) throw error;
        this.#lastError = error.message;
        console.error(error.message);
        this.#message = LOAD_FAILED_NOTICE;
      }
    }
    return newGame(this.#context, seed);
  }

  #createContext(): GameContext {
    const { story, measurer, coverage } = this.#options;
    const area = slotTextBox(this.#layout.story);
    const count = this.#mode === 'fixed' ? this.#lines : area.maxLines;
    const box = story.player ? { ...area, maxLines: count } : area;
    const scale = Math.min(1, area.lineHeight / 60);
    const markup = markupContext(this.#theme, scaledRole(this.#theme.story, scale), this.#theme.colors.text, coverage);
    const cache = new Map<string, readonly Page[]>();
    return {
      story,
      modules: this.#registry,
      combat: this.modifiers,
      pages(source) {
        let pages = cache.get(source);
        if (pages === undefined) {
          pages = layoutText(source, markup, box, measurer);
          cache.set(source, pages);
        }
        return pages;
      },
    };
  }

  /** Theme or orientation changed: new pages for all text, every view rebuilt, the block on screen restarted. */
  #relayout(): void {
    this.#context = this.#createContext();
    this.#state = reduce(this.#state, { type: 'relayout' }, this.#context);
    this.#build();
  }

  #apply(action: GameAction): void {
    const before = this.#state;
    this.#state = reduce(before, action, this.#context);
    if (this.#state === before && action.type === 'tick') return;
    if (this.#state.run.scene !== before.run.scene || this.#state.run.phase !== before.run.phase) {
      this.#options.saves.save(AUTOSAVE_SLOT, this.#state);
    }
    this.#render(false);
    if (before !== this.state) this.#events?.changes(before, this.state, action);
  }

  #activate(action: GameAction) {
    if (this.#events?.active) { this.#events.confirm(); return; }
    if (action.type === 'module' && action.module === 'battle' && typeof action.input === 'string' &&
      this.#events?.timed(this.state, action.input, grade => {
        this.modifiers.grade = grade;
        try { this.dispatch(action); } finally { this.modifiers.grade = undefined; }
      })) return;
    this.dispatch(action);
  }

  #label(text: string, role: TextRole, color: string, slot: TextSlot): Page {
    const context = markupContext(this.#theme, scaledRole(role, slot.typeScale), color, this.#options.coverage);
    return layoutFixedText(text, context, slotTextBox(slot), this.#options.measurer);
  }

  /** Creates every view of the screen for the current theme and layout, then draws the state. */
  #build(): void {
    const root = this.#options.stage.element;
    root.replaceChildren();
    if (this.#browser) root.append(this.#browser.toolbar);
    root.dataset.style = this.#style;
    const label = (text: string, slot: TextSlot) => this.#label(text, this.#theme.ui, this.#theme.colors.text, slot);
    applyThemeColors(root, this.#theme);
    const layout = this.#layout;

    if (this.#options.story.player) {
      const title = document.createElement('h1');
      title.className = 'sw-game-title';
      title.textContent = this.#options.story.title;
      root.append(title);
    }
    const background = document.createElement('div');
    background.className = 'sw-background';
    const sprites = document.createElement('div');
    sprites.className = 'sw-sprites';
    root.append(background, sprites);
    const banner = inscription(root, layout.banner, 'banner', label);
    const battle = combat(root, layout, label, this.#options.assetUrl);

    const caption = new TextSlotView(root, layout.caption, { name: 'caption', cursor: false });
    const endingTitle = new TextSlotView(root, layout.endingTitle, { name: 'endingTitle', cursor: false });
    const story = new TextSlotView(root, layout.story, { name: 'story', cursor: true });
    const notice = new TextSlotView(root, layout.notice, { name: 'notice', cursor: false });
    const portrait = this.#options.stage.orientation === 'portrait';
    const cards = Array.from({ length: portrait ? 4 : 3 }, (_, i) => {
      const card = document.createElement('div');
      card.className = 'sw-card';
      if (i === 3) card.classList.add('sw-memory-card');
      else {
        card.style.left = (portrait ? 60 + i * 330 : 664 + i * 202) + 'px';
        card.style.top = portrait ? 'calc(100% - 1020px)' : '252px';
        card.style.width = (portrait ? 300 : 190) + 'px';
        card.style.height = (portrait ? 430 : 414) + 'px';
      }
      root.append(card);
      return card;
    });
    const panels = modulePanels(root, layout);
    const choices = layout.choices.map((slot, i) => new TextButton(root, slot, `choice-${i}`));
    const hud = Object.fromEntries(HUD_BUTTONS.map((name) => [name, new TextButton(root, layout.hud[name], `hud-${name}`)])) as Record<HudButton, TextButton>;

    const menu = systemMenu(root, layout, {
      close: () => this.#menu(),
      save: key => this.saveTo(key),
      has: key => this.#options.saves.has(key),
      load: key => { this.#menu(); this.loadFrom(key); },
      select: style => { this.#menu(); this.setBattleStyle(style); },
    }, label);
    this.#views = { banner, combat: battle, menu, background, sprites, story, caption, endingTitle, notice, choices, panels, cards, hud };
    this.#drawn = { pageKey: '', choices: '', log: '', cards: '', title: '', caption: '', notice: '', background: '', sprites: '', hud: '' };
    for (const view of [caption, endingTitle, notice]) view.setShown(false);
    this.#render(false);
    this.#views.combat.finish();
    if (this.#menuOpen) this.#setMenu(true);
  }

  setBattleStyle(style: BattleStyle) {
    this.#style = style;
    this.modifiers.style = style;
    this.#layout = this.#measure();
    this.#build();
  }

  #menu() {
    this.#setMenu(!this.#menuOpen);
  }

  #setMenu(open: boolean) {
    this.#menuOpen = open;
    const root = this.#options.stage.element;
    root.toggleAttribute('data-menu', open);
    for (const element of root.querySelectorAll<HTMLElement>(':scope > .sw-slot')) element.inert = open;
    if (open) this.#views.menu.open(this.#style);
    else {
      this.#views.menu.hide();
      this.#views.hud.menu.view.element.focus();
    }
  }

  #hudActions(): Record<HudButton, () => void> {
    const toggle = (key: 'auto' | 'skip'): void => this.dispatch({ type: 'set', settings: { [key]: !this.#state.settings[key] } });
    return {
      menu: () => this.#browser ? this.#browser.open() : this.#menu(),
      back: () => this.dispatch({ type: 'back' }),
      auto: () => toggle('auto'),
      skip: () => toggle('skip'),
      fast: () => this.dispatch({ type: 'set', settings: { speed: this.#state.settings.speed === 'fast' ? 'normal' : 'fast' } }),
      save: () => {
        this.saveTo(MANUAL_SLOT);
        this.#views.hud.save.setPressed(true);
      },
      load: () => this.loadFrom(MANUAL_SLOT),
      theme: () => {
        const { themes } = this.#options;
        const next = themes[(themes.indexOf(this.#theme) + 1) % themes.length] as Theme;
        void this.setTheme(next.id);
      },
    };
  }

  #showText(view: TextSlotView, text: string | null, slot: TextSlot): void {
    view.setShown(text !== null);
    if (text === null) return;
    const page = this.#label(text, this.#theme.ui, this.#theme.colors.text, slot);
    view.show(page);
    view.reveal(page.glyphCount);
  }

  #drawSprites(sprites: readonly Sprite[]): void {
    const { spriteAnchor, spriteBox } = this.#layout;
    const { stage } = this.#options;
    const size = STAGE_SIZE[stage.orientation];
    this.#views.sprites.replaceChildren(
      ...sprites.map((sprite, i) => {
        const element = document.createElement('div');
        element.className = 'sw-sprite';
        const width = Math.min(size.width, spriteBox.width * sprite.scale);
        const height = Math.min(stage.height, spriteBox.height * sprite.scale);
        const centreX = sprite.x !== null ? sprite.x * size.width : spriteAnchor.x + (i - (sprites.length - 1) / 2) * spriteBox.width;
        const bottomY = sprite.y !== null ? sprite.y * stage.height : spriteAnchor.y;
        Object.assign(element.style, {
          left: `${Math.max(0, Math.min(centreX - width / 2, size.width - width))}px`,
          top: `${Math.max(0, Math.min(bottomY - height, stage.height - height))}px`,
          width: `${width}px`,
          height: `${height}px`,
          backgroundImage: `url("${this.#options.assetUrl(sprite.file)}")`,
        });
        return element;
      }),
    );
  }

  #frameArt(): void {
    const { stage, story } = this.#options;
    const art = story.artwork?.[this.#model.background ?? ''];
    const root = stage.element;
    const portrait = stage.orientation === 'portrait';
    root.toggleAttribute('data-group', !!art?.group);
    const focus = art?.focus ?? 0.5;
    root.style.setProperty('--focus', `clamp(100%, ${focus * 100}% + ${(0.5 - focus) * 1080}px, 0px)`);
    if (!this.#model.screen?.battle) return;
    const { left, top, width, tail } = battleFrame(this.#layout, art);
    root.style.setProperty('--tail', tail + 'px');
    const fade = portrait ? 0 : art?.group ? 60 : 160;
    root.style.setProperty('--fade-left', (left > 0 ? left : -fade) + 'px');
    root.style.setProperty('--fade-right', (left + width < STAGE_SIZE[stage.orientation].width ? left + width : left + width + fade) + 'px');
    root.style.setProperty('--fade-width', fade + 'px');
    root.style.setProperty('--fighter-width', width + 'px');
    root.style.setProperty('--fighter-position', left + 'px ' + top + 'px');
    root.style.setProperty('--art-top', (top > 0 ? top : -48) + 'px');
  }

  /** Makes the screen show the current state, touching only what differs from what is drawn. */
  #render(afterLoad: boolean): void {
    const model = viewModel(this.#state, this.#context);
    this.#model = model;
    const views = this.#views;
    const drawn = this.#drawn;

    const { run } = this.#state;
    const root = this.#options.stage.element;
    const opening = run.scene === this.#options.story.start && run.block === 0 && run.page === 0 && run.phase === 'text';
    const kind = run.pending?.module ?? (opening ? 'title' : run.phase);
    if (views.panels.select(kind, model.screen)) drawn.choices = drawn.log = '';
    const panel = views.panels.current;
    const { layout } = this;
    const screenChanged = root.dataset.screen !== kind;
    if (screenChanged) root.dataset.screen = kind;
    if (afterLoad || (screenChanged && model.fadeDuration === undefined) || drawn.background !== model.background) {
      this.#artMs = afterLoad ? (model.fadeDuration ?? 400) : 0;
      if (afterLoad) { views.background.style.setProperty('--sw-fade', '1'); views.sprites.style.opacity = '1'; }
      this.#hidden = false;
      root.removeAttribute('data-art');
    }
    root.toggleAttribute('data-advance', model.awaitsAdvance && !model.revealing && model.storyBoxVisible);
    root.toggleAttribute('data-read', !!this.#events && run.blockWasRead);
    views.banner.set(opening ? titleLines(this.#options.story.title) : undefined);
    views.combat.show(model.screen, afterLoad || model.settings.skip || model.settings.speed === 'fast');
    const background = model.background ?? '';
    if (screenChanged || background !== drawn.background) this.#frameArt();
    if (background !== drawn.background) {
      views.background.style.backgroundImage = model.background === null ? '' : `url("${this.#options.assetUrl(model.background)}")`;
      drawn.background = background;
    }
    const sprites = JSON.stringify(model.sprites);
    if (sprites !== drawn.sprites) {
      this.#drawSprites(model.sprites);
      drawn.sprites = sprites;
    }

    views.story.setShown(model.storyBoxVisible && (this.#mode === 'fixed' || run.phase === 'text'));
    if (this.#mode === 'expanding') views.banner.set(undefined);
    if (model.pageKey !== drawn.pageKey) {
      views.story.show(model.page ?? { lines: [], glyphCount: 0, timeline: { revealAt: [], holds: [] } });
      drawn.pageKey = model.pageKey;
    }
    views.story.reveal(model.revealCount);

    const choices = JSON.stringify([model.choices, model.screen?.buttons]);
    if (choices !== drawn.choices) {
      const [active, inactive, slots] = model.screen
        ? [panel.controls, views.choices, layout.controls] as const
        : [views.choices, panel.controls, layout.choices] as const;
      inactive.forEach(button => button.hide());
      active.forEach((button, i) => {
        const choice = model.choices[i];
        if (!choice) button.hide();
        else {
          const command = model.screen?.buttons[i];
          button.view.element.dataset.action = command?.input ?? '';
          button.setDisabled(command?.disabled === true);
          button.show(this.#label(choice.label, this.#theme.ui, this.#theme.colors.text, slots[i] as TextSlot), () => this.#activate(choice.action));
        }
      });
      drawn.choices = choices;
    }
    const log = JSON.stringify(model.screen?.log ?? null);
    if (log !== drawn.log) {
      panel.log.forEach((view, i) => this.#showText(view, model.screen?.log[i] ?? null, layout.log[i] as TextSlot));
      drawn.log = log;
    }
    const cards = JSON.stringify(model.screen?.cards ?? null);
    if (cards !== drawn.cards) {
      views.cards.forEach((element, i) => {
        const memory = kind === 'memory' && views.cards.length === 4;
        const path = memory ? (i === 3 ? model.screen?.cards?.[1] : undefined) : model.screen?.cards?.[i];
        element.style.backgroundImage = path ? 'url("' + this.#options.assetUrl(path) + '")' : '';
      });
      drawn.cards = cards;
    }
    const title = model.screen?.battle ? null : model.screen?.title ?? model.endingTitle;
    if ((title ?? '') !== drawn.title) {
      this.#showText(views.endingTitle, title, layout.endingTitle);
      drawn.title = title ?? '';
    }
    const caption = model.caption ?? '';
    if (caption !== drawn.caption) {
      this.#showText(views.caption, model.caption, layout.caption);
      drawn.caption = caption;
    }
    const noticeText = this.#message ?? model.notice;
    if ((noticeText ?? '') !== drawn.notice) {
      this.#showText(views.notice, noticeText, layout.notice);
      drawn.notice = noticeText ?? '';
    }

    const hud = `${this.#theme.id}|${JSON.stringify(model.settings)}|${model.canGoBack}`;
    if (hud !== drawn.hud) {
      const actions = this.#hudActions();
      for (const name of HUD_BUTTONS) {
        const label = name === 'theme' ? this.#theme.name : HUD_LABELS[name];
        views.hud[name].showIcon(name, label, actions[name]);
      }
      views.hud.back.setDisabled(!model.canGoBack);
      views.hud.auto.setPressed(model.settings.auto);
      views.hud.skip.setPressed(model.settings.skip);
      views.hud.fast.setPressed(model.settings.speed === 'fast');
      drawn.hud = hud;
    }

    this.#options.audio.sync(model.music, this.#state.sound, afterLoad);
  }

  #onKey(event: KeyboardEvent): void {
    const target = event.target;
    if (this.#browser?.dialog.open || (target instanceof Element && target.closest('.sw-dev,.sw-reading-tools'))) return;
    if (this.#events && !this.#menuOpen) {
      const battle = this.state.run.pending?.module === 'battle';
      if (event.code === 'KeyP' && battle && !event.repeat) { this.#events.pause(); return; }
      if (this.#events.active) {
        if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); this.#events.confirm(); }
        return;
      }
      const keys: Record<string, string> = { KeyA: 'attack', KeyS: 'skill', KeyD: 'defend', KeyI: 'item', KeyF: 'flee' };
      if (battle && keys[event.code]) {
        const index = this.model.screen?.buttons.findIndex(b => b.input === keys[event.code] && !b.disabled);
        const choice = this.model.choices[index ?? -1];
        if (choice) this.#activate(choice.action);
        return;
      }
    }
    if (event.key === 'Escape') {
      this.#menu();
      return;
    }
    if (this.#menuOpen && event.key !== 'Enter' && event.key !== ' ') return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (target instanceof HTMLElement && target.getAttribute('role') === 'button') target.click();
      else if (!this.#menuOpen) this.dispatch({ type: 'advance' });
    } else if (event.key === 'Backspace') {
      this.dispatch({ type: 'back' });
    } else if (/^[1-9]$/.test(event.key)) {
      const choice = this.#model.choices[Number(event.key) - 1];
      if (choice === undefined || this.model.screen?.buttons[Number(event.key) - 1]?.disabled) return;
      this.#activate(choice.action);
    } else {
      return;
    }
    event.preventDefault();
  }
}
