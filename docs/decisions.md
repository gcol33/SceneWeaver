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
("W", "Wa", "Wav", "Wave"); glyph `i` sits at the width of the prefix before
it. The cache is keyed by (font shorthand, string) as designed, and words
repeat, so the corpus needs few canvas calls.

Kerning between a word and the space next to it is not applied. Chromium's
canvas does not report it; the engine is self-consistent without it.

### A glyph's width is its own advance; a line fits by the box of its last glyph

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
a hyphen between letters; after U+2010 and an en dash; on both sides of an em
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
