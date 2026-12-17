# Phase 1 handover: stage and text pipeline

State on 2026-12-17, branch `main`, not pushed.

## What was built

The old engine is removed from the working tree (it stays in git history). The
repository is now a TypeScript (strict) + Vite project with Vitest, Playwright
and ESLint.

| Part | Where | What it does |
|---|---|---|
| Stage | `src/stage/` | Fixed virtual resolution, 1920x1080 landscape and 1080x1920 portrait, scaled to the window by one `transform`. `Stage` is the only code that reads the window size. `TextSlot` is a fixed rectangle with padding and a line count. |
| Text pipeline | `src/text/` | `parseMarkup` (runs with resolved style, pauses, holds, speed) → `segmentTokens` (graphemes via `Intl.Segmenter`, collapsed whitespace, break opportunities) → `layoutAtoms` (measure with a cached `canvas.measureText`, break lines, paginate) → `Page { lines: [{ y, x, width, glyphs: [{ x, w, char, style, revealIndex }] }], glyphCount, timeline }`. Entry points: `layoutText` and `layoutFixedText` in `src/text/index.ts`. No DOM read anywhere. |
| Reveal | `src/text/reveal.ts` | Reveal state is plain data (`timeMs`, `count`, holds); `tickReveal`, `releaseHold`, `completeReveal` are pure. |
| Clock | `src/clock/clock.ts` | One clock; `pause`, `resume`, `advance` (real time), `step` (exact). |
| Fonts and themes | `src/theme/` | A theme is design tokens. `loadFonts` uses the `FontFace` API; nothing is laid out before it resolves. Six Andi themes are ported: nes (Press Start 2P), dos (VT323), 80s (Orbitron regular and bold), cyberpunk (Share Tech Mono, Audiowide), 70s (Righteous), dragonball (Bangers). |
| Renderer | `src/render/` | `TextSlotView` draws a finished `Page`: one element per line, one per glyph at its computed x, all present from the first frame; `reveal(count)` only switches `visibility`. The cursor is an overlay moved by a transform. Decoration is inset shadows. |
| Demo | `src/demo/`, `index.html` | Plays the 372 text blocks of the Andi scenes in a 4-line story slot (8 lines in portrait), with a 2-line log slot and six theme buttons whose labels go through the same pipeline. `?theme=`, `?scene=<id>`, `?block=<n>`. |
| Fixture | `fixtures/andi-blocks.json`, `scripts/extract-andi-blocks.ts` | 139 scenes, 128 of them with text, 372 blocks, 62,115 characters. |

Commands: `npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`
(static `dist/` that also opens from `file://`), `npm run test:e2e:summary`,
`npm run fixtures`, `npm run media`.

## Test results

Run of 2026-12-17 on Chromium 160 (Playwright 1.66, headless), Windows 11:
`npm test` 82 of 82 passed, `npm run test:e2e` 76 of 76 passed in 1.7 min,
`tsc --noEmit` and `eslint .` clean.

### The audit (`tests/e2e/text-audit.spec.ts`, `tests/e2e/audit.ts`)

Every text block × every theme × every window size, stepping the clock one
frame (1000/60 ms) at a time at the default 60 characters per second, reading
the bounding rectangle and computed visibility of every glyph of the page on
every frame.

- 372 blocks × 6 themes × 4 window sizes (1920x1080, 1280x720, 390x844, 844x390) = 8,928 block plays, 9,957 pages
- 1,510,519 frames checked
- 297,970,916 glyph rectangles read and compared
- failures: 0

It fails when: a glyph's rectangle differs from the first frame (so no visible
glyph moves, and no hidden one either); the slot or its text area changes size
or position; a glyph lies outside the text area of its slot; the lines on the
first frame differ from the fully revealed page; a glyph's rectangle is not
where the engine computed it (x, y, width, line height, within 0.05 screen px)
or its line is not the engine's line; the visible glyphs are not exactly the
first `reveal.count`; the count decreases.

The same audit runs over ten stress texts in all 24 cells (words wider than the
box, hyphens, em dashes, slashes, Japanese with kinsoku punctuation, emoji
sequences and flags, kerning pairs, style changes inside a word, pauses, holds,
speed changes, combining marks, non-breaking and zero-width spaces, forced
breaks): 0 failures.

Per-cell numbers: `npm run test:e2e:summary` after a run.

### The audit catches what it is for (`tests/e2e/audit-detects.spec.ts`)

Nine tests break the page on purpose and require the audit to report it: a
glyph moved mid-reveal, a glyph jumping to the next line, a line pushed
sideways, a slot changing height, glyphs outside the box, letter spacing the
engine did not measure, a different font at draw time, a glyph shown early.

### Engine line breaks against the browser's own paragraph layout (`tests/e2e/native-parity.spec.ts`)

Each plain block (367 of 372; the other 5 contain emphasis) is also given to
Chromium as an ordinary wrapping paragraph in the same font and width. 6 themes
× 2 orientations = 4,404 block layouts, 15,684 lines: 4,401 break identically;
3 end one line one word earlier than Chromium (80s portrait 2, 70s landscape 1),
each within the kerning margin explained in `docs/decisions.md`. No engine line
is wider than the box when Chromium measures it.

### Other browser tests (`tests/e2e/stage-and-fonts.spec.ts`)

With font requests held back: no glyph exists before the fonts arrive; a theme
switch leaves the running page untouched (same DOM nodes, reveal continues)
until the new fonts are loaded, then restarts the block. Overlapping theme
switches apply only the last. A window resize in the same orientation changes
the stage transform and leaves the stage's inner HTML identical. Turning to
portrait relayouts for the portrait stage. `dist/index.html` runs from
`file://`. Click, Space, Enter and the theme buttons work.

### Unit tests (`tests/unit/`)

Markup (styles, tags, errors), segmentation (whitespace, graphemes, break
rules, timing carried over dropped spaces), layout (fit at exact width, long
words, hyphen and CJK breaks, kerning positions, last glyph inside the box,
mixed styles in a word, pagination, centring, one measurement per distinct
string), reveal timeline and reducer, clock, stage fit, slot geometry.

## Old against new, recorded

[docs/media/](https://github.com/gcol33/andi-escape-from-rennweg/tree/master/docs/media), made by `npm run media` (scene `ANNA_battle`, first block, 1280x720):

- `old-andi-word-jump.webm` / `.gif`: the old game. Measured while recording
  (`old-andi-word-jump.txt`): 2.79 s after page load, when the "n" of "growing"
  is typed, the five characters "growi" that were already on the first line
  move down 21.9 px to the second line.
- `new-sceneweaver-same-block.webm` / `.gif`: the same block in the demo
  (70s theme).

A probe of the first text block of the first 12 scenes with the same watcher
(`scripts/jump-watcher.ts`) found such a step in 8 of them. In `ANNA_defeat`
"whisker" moves down when the "s" is typed and, one step later when "?" is
typed, the whole word moves back up.

## Deviations from `architecture.md`

All recorded with reasons in `docs/decisions.md`. The ones that change the
written design:

1. Measurement is by growing prefixes of a word, cached by (font, string), not
   one width per segment: a glyph's x needs the kerning inside its word.
2. `Glyph.w` is the grapheme's own advance, and a line fits by the box of its
   last glyph. This lets the audit compare browser rectangles with engine
   numbers, and costs 3 of 4,404 layouts breaking one word earlier than
   Chromium would.
3. `Line` also carries `x` and `Page` carries `glyphCount` and `timeline`
   (the reveal schedule), beyond the shape sketched in the design.
4. The renderer does not set a glyph's width or its baseline; both come from
   the browser drawing that one grapheme in the measured font.

## Known limits

- Each grapheme is drawn alone: no shaping across graphemes (Arabic, Indic
  scripts) and no ligatures. Latin, CJK and emoji are fine.
- The matrix runs on Chromium only. Firefox and WebKit are untested; the
  construction (measure and draw with the same browser, place every glyph) does
  not depend on Chromium, but that is unmeasured.
- Break rules are a small own set, not UAX #14; no soft hyphen, no hyphenation.
- No kerning between a word and an adjacent space.
- No widow control or page balancing: pages fill greedily.
- A theme font too tall for its slot's line height would overlap lines; nothing
  checks ascent and descent against the line height yet.
- Characters missing from a theme font (the em dash in Press Start 2P, emoji)
  are drawn in the browser's fallback font. Measuring and drawing agree, but
  the fallback depends on the fonts installed on the machine, so pagination of
  such text is not identical across machines until themes ship a fallback font.
- The cursor and keyword colours are the only effects; shake, wave and glow are
  not built. They belong on the overlay or as transforms on placed glyphs.
- The demo's `Demo` class is a stand-in for the state machine.

## Where phase 2 starts (state machine and story compiler)

- Replace `src/demo/demo.ts` by the reducer of the design: state
  `{ scene, block, page, reveal, flags, … }`, actions `advance`, `choose`,
  `skip`, `tick`. `RevealState` and its three functions in
  `src/text/reveal.ts` are already written to be a slice of that state;
  `Demo.advance` shows the order of cases (held → running → next page → next
  block).
- The view model step is `layoutText(source, markupContext(theme, role, colour),
  slotTextBox(slot), measurer)`; the views only need `show(page)` and
  `reveal(count)`.
- Story compiler: replace `scripts/extract-andi-blocks.ts`. It needs a YAML
  parser for the frontmatter (actions, `random_flavor`, flags), the `### Choices`
  section, and validation of targets, assets and flags. Choice buttons are
  fixed slots laid out with `layoutFixedText`, so an overlong choice is a
  `TextOverflowError`.
- Build-time overflow check per theme: the pipeline is pure once it has a
  `Measurer`, so the check can run in headless Chromium (canvas measurer) over
  `story.json`; `tests/e2e/audit.ts` is most of that loop already.
- Port the remaining 13 themes as tokens in `src/theme/themes.ts`; several use
  system fonts (Georgia, Segoe UI) and need a bundled font to be deterministic.
- The test handle `window.sceneweaver = { clock, stage, demo }` is what the
  browser tests drive; keep an equivalent when the demo is replaced.
