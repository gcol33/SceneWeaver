/**
 * Text that stresses the layout rules the Andi corpus barely touches: words
 * wider than the box, break opportunities without spaces, characters only the
 * fallback font has, composed characters, kerning and ligature pairs, style
 * changes inside a word, pauses and holds. Every character is in the fonts of
 * every theme; text in scripts no bundled font covers is refused by the build
 * and has its line-breaking rules tested without a browser.
 */
export const STRESS_TEXTS = [
  'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(4),
  `Short ${'W'.repeat(120)} tail and more words after the long one to fill a second line of text.`,
  'A well-known state-of-the-art word-by-word hyphen-ation test-case that-keeps-going-and-going-and-going across the line—with em dashes—and/or slashes/everywhere, twice over to wrap again and again.',
  'Symbols from the fallback font ✓ ✗ ★ ☆ ♥ ⚠ stand in★the★middle of words, at line ends ✓ and in runs ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★ end.',
  'AVATAR WAVE To. Ty, V. A. "LT" Yo. P. AWAY TAXI fi fl ffi office fluffy affine VAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVAVA.',
  'Styles in**side** a w*or*d, {color=#ff00ff}coloured{/color} text, a {k=item}keyword{/k}, **bold words that wrap over the end of the line and carry on to the next one**, and *italic words that do the same thing over a line end*.',
  'A pause{w=0.2} then a hold{w} then {cps=200}fast text that races ahead{/cps} and {cps=15}slow text{/cps}.',
  'Tschüß, Käsekrainer, Ökologie, cafe\u0301, nai\u0308ve, 10\u00A0km, zero\u200Bwidth\u200Bspace\u200Bbreaks\u200Bin\u200Ba\u200Bvery\u200Blong\u200Bcompound\u200Bthat\u200Bhas\u200Bno\u200Bother\u200Bopportunities\u200Bat\u200Ball.',
  'First paragraph.\nSecond paragraph after a forced break.\n\nThird after a blank line.',
];
