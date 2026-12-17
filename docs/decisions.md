# Design decisions

Decisions taken while building, with the reason for each. Where one departs
from `architecture.md`, it says so.

## Phase 1: stage and text pipeline

### The engine draws each grapheme itself; it does not imitate the browser's line breaker

Pretext (chenglou/pretext) predicts where the browser will break a paragraph
that the browser then lays out. To do that for every engine it carries each
engine's break tables and fitting rules (its `measurement.ts` documents, among
others, that Chromium's canvas cuts a string at every space and reports no
kerning across it, while Chromium's page layout shapes the spaces in).

SceneWeaver does not hand the paragraph to the browser. It places every
grapheme in its own absolutely positioned element at the x and y it computed.
The browser cannot disagree with a line break, because it never makes one.
What is taken from Pretext is the measuring method: `canvas.measureText` plus
`Intl.Segmenter`, with a cache, and no DOM read.

What this rules out: text that needs shaping across graphemes (Arabic joining,
Indic conjuncts) and ligatures across graphemes, since each grapheme is drawn
alone. Latin, CJK, kana and emoji are unaffected. The cheap test: a string in
such a script in the stress texts of `tests/e2e/text-audit.spec.ts`; the audit
passes (geometry holds) while the drawn text is visibly unjoined. Lifting it
means drawing a shaped run per word and revealing with a clip, behind the same
`Page` interface.

### Measuring unit: growing prefixes of a word, not one width per segment

`architecture.md` says "measure each segment once, cache by (font, segment)".
A glyph's position inside a word depends on kerning with its neighbours, so one
width per word is not enough to place its letters. For each run of glyphs
between two spaces, each same-style stretch is measured as growing prefixes
("W", "Wa", "Wav", "Wave"); the box of glyph `i` ends where the prefix that
ends with it ends (changed in phase 2, see "Kerning moves the second glyph of
a pair"). The cache is keyed by (font shorthand, string) as designed, and words
repeat, so the corpus needs few canvas calls.

Kerning between a word and the space next to it is not applied. Chromium's
canvas does not report it; the engine is self-consistent without it.

### A glyph's width is its own advance; a line fits by the box of its last glyph

(Phase 2 changed the placement so that the box of the last glyph ends at the
kerned advance; the engine then fits a line as the browser does. See "Kerning
moves the second glyph of a pair".)

`Glyph.w` is the advance of the grapheme measured alone. That is the width of
the element the browser draws for it, so the browser audit can compare the
rectangle the browser reports with the engine's number: a wrong font, a
synthetic bold that measures differently, or letter spacing would show up.

A line fits when the right edge of its last glyph's own box is inside the text
area. The browser's paragraph layout fits by the kerned advance instead, which
for a last glyph with negative kerning is up to a few pixels narrower. So the
engine ends a line one word earlier than the browser would when the browser's
line would end within that kerning distance of the box edge. Measured on the
Andi corpus (`tests/e2e/native-parity.spec.ts`): 3 of 4,404 block layouts
(367 plain blocks, 6 themes, 2 orientations) differ this way, all others break
exactly where Chromium's own paragraph layout breaks.

### Line breaking rules are the engine's own, small set

Greedy first fit. Break opportunities: after a collapsed whitespace run; after
a hyphen between letters or digits (phase 2: digits too, "fx-|991EX", as
Chromium, Firefox and WebKit all break there); after U+2010 and an en dash; on both sides of an em
dash; after a slash before a letter; on both sides of ideographs, kana,
full-width forms and emoji; at a zero-width space. No break before closing
punctuation or after opening punctuation. A word wider than the box is cut
between graphemes after first moving to a fresh line. This is not UAX #14; it
is the subset the content needs, and it matched Chromium on the whole corpus.
Soft hyphens and hyphenation are not implemented.

### The space at a line break is dropped, not hung

It is not part of any line and has no glyph. A pause or hold that was attached
to it moves to the next glyph, and it takes no reveal time.

### Slots fix the line height; themes choose font and size

A slot has a size, a padding and a line count, so its line height follows.
Themes set family, size, weight and colours. A theme font that is too large for
the slot's line height would overlap lines; that is a theme error to be caught
by the build check of phase 2, not something the slot adapts to.

### Emphasis is a theme token

`**bold**` and `*italic*` resolve to whatever the theme declares: a weight, a
slant or a colour. A theme with one font file (Press Start 2P, VT323) declares
a colour, so the browser never synthesises a bold face. Where a theme asks for
italic without an italic file (Orbitron), the browser slants the regular face;
the audit shows canvas and page agree on its widths.

### Markup errors and overflow are errors

Unknown tags, unclosed emphasis, unknown colours or keyword classes throw
`MarkupError`. Text that needs more than one page in a slot that cannot
paginate throws `TextOverflowError`. Asterisks with whitespace on both sides
are literal text.

### `{w}` holds, `{w=seconds}` pauses, `{cps=N}…{/cps}` sets the speed

As in Ren'Py. The reveal schedule is part of the page (`Page.timeline`), so the
reveal state is the elapsed time and one integer, advanced by pure functions.

### The first glyph appears after one character interval

At time 0 nothing is visible, and every glyph is already placed. The browser
audit relies on this to compare the first frame with the finished page.

### One build that opens from disk

The old game ran from a USB stick. Chrome refuses module scripts on `file://`,
so the build emits a single classic script (`vite.config.ts`). The demo fixture
is bundled, not fetched, for the same reason.

### The scene extractor is not the story compiler

`scripts/extract-andi-blocks.ts` reads only what the phase 1 demo needs: the
scene id from the file name and the text blocks of the body. It does not parse
the YAML frontmatter. The story compiler of phase 2 replaces it and needs a
real YAML parser.

### Vertical glyph position comes from the browser's line box

The engine fixes each line's top and height. Where the baseline sits inside
that height is the browser's half-leading rule for the theme font. It is the
same on every frame and every screen, so nothing moves, but the engine does not
compute it.

## Phase 2: story compiler, state machine, game screen

### Text fit is checked in real browsers, driven by Playwright; everything else in Node

Whether a text fits its slot depends on glyph advances and kerning as the
browser's text shaper computes them. A Node canvas (node-canvas, skia-canvas)
has its own shaper and font rasteriser, so a check there could pass a label
that the player's browser wraps. `scripts/check-story.ts` therefore starts a
Vite server, opens `check.html` in a headless browser and runs `checkFit`
(`src/check/text-check.ts`) there with the engine's own canvas measurer, for
every theme and both orientations. `npm run build` runs it in Chromium;
`npm run check:all` runs it in Chromium, Firefox and WebKit. `checkFit` is
pure given a measurer, so its failing cases are unit-tested with a fake one.
Syntax, schema, targets, assets, names, reachability and glyph coverage need
no measurement and run in Node, in the Vite plugin as well as in the script.

### Glyph coverage is read from the font files, and each glyph names the one font that draws it

`src/font/font-file.ts` reads the `cmap` table (formats 0, 4, 6, 12) of every
font file a theme declares. `assignFonts` (`src/text/font-chain.ts`) gives
each grapheme its style's family if that family has every code point of the
grapheme in all its faces, otherwise the first of the theme's
`fallbackFamilies` that has. A grapheme no family has is a `MissingGlyphError`,
which the build reports with scene, block, theme and character. The CSS
`font-family` of a glyph is therefore always a single loaded family known to
contain it; the browser never picks a font. The fallback of all six themes is
Noto Sans Symbols 2 (stars, check marks, warning signs), bundled with its
licence.

Consequence: text in a script no bundled font covers (Japanese, emoji) is a
build error. The phase 1 stress texts with such characters moved out of the
browser audit; their line-breaking rules stay unit-tested, and a unit test
asserts that such text is refused.

### Text is normalised to NFC before it is segmented

Fonts map the composed character ("ü" U+00FC); a decomposed "u" + U+0308 would
fail the coverage check or be drawn from two glyphs.

### Measured strings carry a zero-width non-joiner between graphemes

Found by the first screenshot of the game: Press Start 2P and VT323 have "fi",
"fl" (and VT323 "ff") ligatures. The engine draws every grapheme as its own
element, so a ligature can never be drawn, but `measureText("fi")` returned the
ligature's width and every later glyph of the word sat one cell too far left
("offce"). Measured in Chromium, Firefox and WebKit: a ZWNJ between the
letters gives the unligated width and keeps pair kerning in all seven fonts.

### The measuring canvas is a detached `<canvas>` element

`OffscreenCanvas` does not exist in Playwright's WebKit build; the page did
not start there.

### The story format is a subset of YAML with its own parser

`src/compiler/yaml.ts` (about 220 lines) reads what the 139 Andi scenes use:
nested maps and lists, quoted and plain scalars, flow lists of scalars,
comments. Every node keeps its line, which the diagnostics need, and scalars
stay text so that the field schema decides what is a number. Block scalars,
flow maps, anchors and tabs are errors with a line number.

### Modules own their fields through two registries

A module has a compile-time half (`ModuleSchema`: the fields of its scene
actions and choice annotations, declared with the field DSL in
`src/compiler/fields.ts`) and a run-time half (`ModuleRuntime`: action
handlers, a state slice, a reducer for its own inputs). The compiler and the
reducer look both up by action type; neither names a module. Battle, quiz,
tarot and memory have schemas only so far, so their scenes compile and are
validated, and play that reaches one stops at phase `module` with the pending
action recorded in the state.

### A scene action runs on entering the scene or after its text, as its handler says

`reset` and `wake_sequence` run on entry (they change what the scene shows);
`goto`, `roll_dice`, `grant_skill` run once the text is read. Actions run in
file order and stop at the first that leaves the scene.

### The game is referenced in place, not copied

`games/andi.ts` points at the sibling checkout `../andi-escape-from-rennweg`
(or `SW_ANDI_ROOT`). The engine repository holds no game content. The dev
server serves the game's assets from there under `game/`; the build copies the
70 files the story names (139 MB) into `dist/game/`. The Andi repository is
not modified.

### Differences from the old engine's reading of the scene files

- `use_items` in frontmatter was ignored by the old compiler; it now removes
  the items when the scene is entered.
- A scene id that differs from its file name (`agnes_battle.md` holds
  `AGNES_battle`) is a warning, not an error, because the content is not to
  be changed.
- `ending_title` and `no_restart` on a scene that has choices or actions
  (`win_screen`, `victory_screen`) have no effect and are reported as warnings.
- "Play again" enters the game's restart scene (`memory_start`), as the old
  engine did. Until the memory module exists that scene shows the module
  notice.

### The state stores the text blocks of the current visit

`RunState.blocks` holds the block sources of the visit (the chosen random
variant, a flavour text, what an action presented), so a save resumes with the
same text and the reducer never re-rolls it. Pages are not stored: they depend
on theme and orientation and are recomputed; a theme switch, a turn of the
window and a load all restart the block on screen from its first page.

### Randomness is a seed in the state

Dice, random variants and flavour texts draw from a mulberry32 seed kept in
`RunState.rngSeed`. The same seed and the same inputs give the same game,
which is what lets the browser playthrough replay paths found in Node.

### The module notice offers "Start over"

A scene waiting for a module is a dead end of the story, and "Play again"
itself leads to one (the memory recap). The notice screen therefore offers a
soft restart, which keeps key flags, key items and skills.

### Choices are shown under the last page of the scene's text

The story box keeps the last page while the choices or an ending are on
screen, without the cursor. A visit without text shows no story box. The box's
slot never changes either way.

### Centred slots centre their lines vertically too

`align: 'center'` now centres the block of lines between top and bottom, so a
one-line label in a two-line portrait button sits in the middle.

### Kerning moves the second glyph of a pair

Phase 1 put glyph `i` at the width of the prefix before it. For a kerned pair
"AV" that leaves the V where it would stand unkerned and takes the kerning
out of the distance to the glyph after it. Found in Bangers, where `.'` is
kerned by 9.7 px at 44 px: the apostrophe stayed put and the quotation mark
after it was drawn 0.8 px to its left. A glyph now sits at the width of the
prefix that ends with it, minus its own advance, which is where the browser's
shaped text has it. Its box then ends at the kerned advance, so a line fits
by the same number the browser's paragraph layout uses.

### The audit compares glyph positions with the browser's own shaped word

For every word on every audited page the audit sets the same word as one text
node in the same font (ligatures off, as the engine cannot draw them) and
compares where the browser puts each grapheme with where the engine put it,
relative to the first. This replaced a geometric rule ("a glyph starts to the
right of the glyph before it"), which legitimate kerning breaks: Bangers puts
the apostrophe of `.'` to the left of the period's left edge.

The accepted distance is 0.25 px. Measured over the Andi texts (256,773 words
per browser): at most 0.016 px in Chromium and 0.00004 px in Firefox for five
of the six themes. Two exceptions are written into `tests/e2e/matrix.ts`:

- The 70s theme, up to 2.40 px. See "Open: fonts that split kerning between
  both glyphs" below.
- Playwright's WebKit lays page text out with whole-pixel advances while its
  canvas reports fractions (measured: "air," in Righteous at 40 px has its
  letters at 0, 24, 33, 49 in the page and at 0, 24.32, 33.75, 47.79 from the
  canvas). The shaped word is no reference there, so the comparison is not
  made in WebKit; every other audit rule is.

### Open: fonts that split kerning between both glyphs

Righteous kerns a pair by shortening the advance of both glyphs ("Yo" at
40 px: 0.41 px off the Y, 0.39 px off the o). Canvas text widths give only
the sum per pair. The engine puts the whole sum before the second glyph,
which is exact for fonts that kern through the first glyph only (the story
fonts of the other five themes measure within 0.016 px), and leaves the second glyph of a Righteous pair too far
left by its own share: 0.4 px for "Yo", 1.3 px for "r,", 1.6 px for "To",
2.4 px for `."`. The glyph after the pair is exact again, and line widths
are exact, so no line breaks differently.

The missing number is in the font file (GPOS pair adjustment, second value
record). Canvas cannot give it. Reading it means a pair-kerning evaluator over
the font's tables, which would also make glyph advances available without a
browser. This is a change of what the engine measures with, so it is left as
a decision and not made here.

### A line that fills its box exactly fits

Text widths come back as 32-bit floats. In Firefox, 45 cells of VT323 at
20.8 px in the 936 px portrait box summed to 936.000006 and the last word
moved to the next line, where Firefox's own paragraph kept it. A line may
exceed the box by 0.001 px.

## Phase 3

### Shaping and drawing

HarfBuzz shapes each contiguous style and timing run inside a word. Lines
break on advances. A cut reshapes both pieces to keep kerning inside each
line. A cluster reveals together, including ligatures. The baseline uses
the font's horizontal extents. Coverage comes from the same HarfBuzz face.

The open Righteous question above involved a legacy TrueType kern table.
The bundled face has no GPOS. In harfbuzzjs 1.6.4, shaping Yo returned
1270 and 1186, the unkerned advances. The table specifies -41 units.
The shaper reads horizontal format 0 pairs from the face and splits the
adjustment evenly, including the second glyph's ink offset. HarfBuzz owns
GPOS for faces with that table.

The in-page audit probe used all six themes at 1280 by 720 in all three
engines with the string ?Yo To air, office filled up. "They went." A full
fifteen, first!?. Natural-width spans failed 12 width checks in Orbitron
and one in Bangers per browser. In Chromium the first Orbitron Y drew
19.354 screen pixels for an advance of 16.488. SVG draws the exact glyph
IDs via glyphToPath, with separate offsets and advance cells. It passed
all 18 probes. The audit checks the path data and rectangles and compares
word positions against native text at 32 times the size, dividing back
to stage units to reduce rounding. Largest distance was 0.031 px in the
probe. The tolerance is 0.25 px everywhere.

The Node fit check uses the same WASM and font files. The disk build
inlines the module and WASM and embeds the font bytes for file URLs.
HTTP loads the theme files on demand. Native FontFace registration lets
the audit independently shape the original text. The game draws SVG.
