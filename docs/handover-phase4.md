# Phase 4 | Andi presentation and battle feedback

## Review the screens

Each link opens a standalone HTML sheet. Click a capture to enlarge it and press Escape to return. Each pair shows 1280 × 720 and 390 × 844. The 12 pairs cover the opening, dialogue, choices, Tabletop, Pokémon, Expedition 33, a roll in progress, quiz, tarot, memory, ending and save/load.

| | | | |
| --- | --- | --- | --- |
| [70s](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/70s.html) | [80s](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/80s.html) | [90s](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/90s.html) | [Cyberpunk](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/cyberpunk.html) |
| [DOS](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/dos.html) | [Dragon Ball](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/dragonball.html) | [Final Fantasy](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/finalfantasy.html) | [Game Boy](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/gameboy.html) |
| [Harry Potter](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/harrypotter.html) | [Lord of the Rings](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/lotr.html) | [Manga](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/manga.html) | [NES](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/nes.html) |
| [Prototype](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/prototype.html) | [SNES](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/snes.html) | [Space Opera](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/spaceopera.html) | [Star Wars](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/starwars.html) |
| [Vaporwave](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/vaporwave.html) | [Y2K](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/y2k.html) | [Zelda](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/zelda.html) | |

Run `npm run build` then `node scripts/contact.ts` to regenerate the sheets in Chromium. A theme ID such as `nes` limits capture to one sheet. The generator and interaction tests use the same scenes from [tests/support/screens.ts](../tests/support/screens.ts). I reviewed all 456 captures and adjusted the portrait battle panels and the tarot artwork to keep faces visible. The generator opens each sheet and checks the images and enlargement controls.

## Screen design

- The opening title shares the first story page. A framed dialogue box sits along the bottom with choices above it. The icon strip provides quick save and load for slot 1. Escape or the menu icon opens three local slots and the battle presentation selector. The palette icon cycles themes.
- [Layout](../src/view/layout.ts) owns the fixed stage rectangles for landscape and portrait. Themes supply fonts, colours, frame edges and ornaments. All 19 use the same geometry for a given orientation and battle presentation. The build checks text at the same role scales used for drawing.
- [NES](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/nes.html) shows the portrait composition. Both combatants' health panels sit above the artwork. The round, taunt, messages and command grid have reserved positions. The portrait stage keeps the foreground illustration proportional and extends its colours behind the stage edges. The tarot scene positions Franz beside the spread on desktop and above it on the phone.
- [90s](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/90s.html) uses bevels and Silkscreen, [70s](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/70s.html) uses rounded warm frames and Righteous, and [Y2K](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/media/phase4/y2k.html) pairs Audiowide controls with Carlito prose. The bundled fonts include portable substitutes for system faces in the source CSS. Gelasio covers Georgia, Share Tech Mono covers Courier, Bebas Neue covers condensed system lettering and Carlito covers system sans. The build ships 14 font files with licence notices in [public/fonts](../public/fonts).
- HarfBuzz shapes across timing boundaries so pauses preserve kerning. A hold inside a ligature still takes effect. The reveal uses fixed glyph positions. The tests cover timing and browser line-break parity.

## Battles

[Combat presentation](../src/view/combat.ts) consumes the same resolved turn for all three interfaces. Tabletop puts the commands on the right, Pokémon uses opposing panels and colour-coded moves, and Expedition 33 puts commands on the left with the log on the right. Health and resource meters, round or intent, enemy dialogue and action results update in place. Karl’s roll threshold and the Charcoal spent by Coal Dust retain their phase 3 values.

The reducer records the actual outgoing and incoming twenty-sided attack rolls. The engine clock advances the animated faces in ten 56 ms steps. Click the stage to finish a roll or use skip. Commands remain available during the animation. The dice screenshots capture the animation mid-roll, so the faces can still differ from the resolved log. Enemy dialogue uses battle events and turn state. Neither effect consumes extra random draws. Standalone story dice branches still resolve immediately.

## Verification

`npm test` passed 357 tests across 22 files. `tsc --noEmit`, `eslint .` and `npm run build` succeeded. The font and text checks covered 950 texts in 19 themes with zero fit errors.

`npm run test:e2e` passed 882 tests with four workers in 41.8 minutes. After the final portrait label, plate, menu shading and tarot composition adjustments, I repeated the 312 tests covering the game screens, real input, modules, playthroughs, stage, fonts and audit detection. All passed in 9.0 minutes. The story and stress glyph sweeps and native line comparisons are from the full run. Those text layouts were unchanged by the adjustments.

| Browser | Full suite | Follow-up | Panel stability | Ending runs | Glyph audit cells | Largest shaping distance |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium | 294/294 | 104/104 | 24/24 | 44/44 | 76/76 | 0.000 px |
| Firefox | 294/294 | 104/104 | 24/24 | 44/44 | 76/76 | 0.004 px |
| WebKit | 294/294 | 104/104 | 24/24 | 44/44 | 76/76 | 0.031 px |

- The [interaction tests](../tests/e2e/interaction.spec.ts) trace panel rectangles on animation frames during real pointer and keyboard input across 12 screens in both orientations.
- Each browser reached 22 endings at both review sizes. The final runs covered 10,084 pages, 1,008,798 reveal frames, 2,730 messages and 175,018,385 rectangle reads per browser.
- The glyph audit ran at 1920 × 1080, 1280 × 720, 390 × 844 and 844 × 390. Each browser covered 31,616 blocks, 39,304 pages, 5,113,296 frames and 850,240,992 glyph rectangle reads with zero failures. Native line breaks matched in all 15,656 paragraph comparisons per browser. Run `npm run test:e2e:summary` after the full suite for per-theme figures.

## Remaining items

The source game contains only `BOSS_TIME.mp3` of the three named tracks. The game adapter resolves available phase cues. Missing `BOSS_TIME_INTENSE.mp3` and `BOSS_TIME_FINAL.mp3` leave the current music playing. Distinct later transitions require those recordings.

The build still reports 16 story diagnostics, including the unreachable `dnd_group_battle_coffee` scene, and Vite reports browser externalization of the Node module loader and the size of the embedded game bundle. The built page passed the local-file test in all three engines.
