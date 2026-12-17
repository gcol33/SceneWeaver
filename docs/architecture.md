# SceneWeaver architecture

A markdown-first visual novel engine for the browser in which every pixel of
layout is decided by the engine, once, as data. The browser draws what the
engine has placed; it never decides where text goes.

## What broke in the Andi game, and the principle each failure points to

Read in `andi-escape-from-rennweg` (2026-12-17):

| Observed in the code | Principle |
|---|---|
| The typewriter appends one character and rewrites `innerHTML` on every tick (`typewriter.js:79-80`); a half-typed word fits on a line, then jumps when it grows | Layout is computed for the whole page before the first character appears; revealing never changes layout |
| The blinking cursor is an inline `::after` with a margin (`style.css:441`); it takes width and vanishes at the end, so the last line can re-wrap | Overlays (cursor, highlights, effects) are drawn on top of laid-out glyphs and take no layout space |
| Pages are measured in a hidden copy on `<body>` with hand-copied styles (`pagination.js:33-62`); theme rules on `#story-output` do not reach it | Measurement and drawing read one style object; there is no second copy of any style |
| `engine.js` and the text module each measure, paginate, format bold and listen to resize (`engine.js:4237-4336`) | One text pipeline, one owner; everything else calls it |
| Font size in `vw`, re-pagination on every resize | Text slots keep fixed virtual dimensions. The stage scales and positions them on resize |
| Fonts load with `font-display: swap`, nothing waits for them | No layout before the theme's fonts are loaded; a font load triggers a relayout of the whole page and is never seen mid-reveal |

## How established engines do it

- Ren'Py lays out text once and reveals already-placed glyphs; the typewriter is a
  text shader drawing each character as a quad (Ren'Py docs, `text.rst`, text shaders).
- Godot `RichTextLabel` reveals "characters after shaping" to stop words jumping lines;
  revealing before shaping causes the jump (Godot forum, 2025).
- Unity TextMeshPro reveals with `maxVisibleCharacters` over a finished layout.
- Ren'Py and Phaser both lay out the game at a virtual resolution and scale the result.
- Pretext (chenglou/pretext, 2026) measures and breaks lines in JS with
  `canvas.measureText` + `Intl.Segmenter`, no DOM reads; reported line counts match
  the browser across Chrome, Safari and Firefox.

## Layers

```
scenes/*.md ──compile──▶ story.json ──▶ State machine ──▶ View model ──▶ Renderer
                (build-time checks)      (pure, data)      (layout)      (DOM, draws only)
```

### 1. Stage

- Landscape uses a 1920×1080 stage. Portrait uses a width of 1080 and a minimum
  height of 1920. On tall phones the illustration uses the additional height
  between the toolbar and bottom controls. The save menu stays centred.
- The stage measures the viewport inside the device's safe area and applies one
  CSS scale transform. A slot's vertical anchor is a fraction of stage height
  plus an offset in virtual pixels. The renderer and the layout model use the
  same anchor, so a change in height preserves the current reveal.
- The game can provide a horizontal focus for each illustration. Battle art
  also specifies the eye line, left extent of the pose and preferred widths.
  The layout uses these to place the fighter beside the speech tail on desktop
  and above the bubble on phones.
- Consequence: a page of text breaks identically on every screen of the same orientation,
  so pagination can be computed and checked at build time.

### 2. Text pipeline (the core of the engine)

Pure functions, no DOM reads:

1. **Parse** markup into runs: `{text, style}` where style is a resolved object
   (font, size, weight, colour, effect). Inline markup: bold, italic, colour,
   keyword classes, speed and pause tags (`{w}`, `{cps=..}` in the Ren'Py sense).
2. **Segment** with `Intl.Segmenter` into graphemes and break opportunities.
3. **Shape** each style run with HarfBuzz under its resolved font;
   cache by `(font, segment)`.
4. **Break** into lines for the text box width, then into pages for the box's line
   count. Output: `Page { lines: [{y, glyphs: [{x, w, char, style, revealIndex}]}] }`.
5. The page is complete before any glyph is shown. Reveal state is one integer.

Rules:
- The text box has a fixed size per layout slot (story box, battle log, choice button,
  tooltip). Nothing in the box grows with content.
- Text that does not fit a fixed slot is a build error, never a runtime truncation.
- Fonts are declared by the theme and loaded with the `FontFace` API before the first
  layout; theme switch = load fonts, then relayout.

### 3. Renderer

- Draws a laid-out page: one absolutely positioned element per line, each shaped cluster an SVG outline group
  at its computed `x`; reveal toggles `visibility`, never inserts content.
- Cursor, keyword glow, shake and wave effects are transforms or overlays on placed glyphs.
- Alternative backend (canvas) is possible behind the same `Page` interface.

### 4. State machine

- Game state is plain data: scene, block, page, reveal, flags, key flags, inventory,
  history, module state. Inputs (advance, choose, skip, tick) are actions; a pure
  reducer returns the next state.
- Saves, undo, replay and tests all fall out of this: a save is the state; a test is a
  list of actions and an expected state.
- Time comes from one clock that can be paused and stepped (tests run frame-exact).

### 5. Modules

Battle, QTE, quiz, inventory, overworld, memory: each registers actions, a state slice,
scene actions for the markdown, and views built from the same stage and text pipeline.
A module never measures or positions text itself.

### 6. Themes

Themes set colours, fonts and decoration through design tokens. They cannot change slot
sizes. Every theme is checked at build time against every text block.

### 7. Story compiler

Markdown + frontmatter to validated `story.json`: unknown scene targets, missing assets,
unknown flags and text that overflows a fixed slot in any theme fail the build.

## Definition of done for the text system

An automated browser test plays every text block of the story under every theme, at
several window sizes in both orientations, and records every glyph's on-screen rect on
every frame. It fails when:
- a glyph that is already visible moves, or the text box changes size during a reveal;
- any glyph lies outside its box;
- line breaks differ between the first frame and the fully revealed page.

## Port of the Andi game

The game's 139 scenes, 19 themes, battle, QTE, quiz and inventory content are the
acceptance suite: the engine is finished when the game runs on it unchanged in content.
