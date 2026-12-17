# Phase 3 handover

SceneWeaver compiles the 139 Andi scenes from the sibling checkout. Set
`SW_ANDI_ROOT` to change the source directory. The Andi checkout stays
unchanged. The game adapter in `games/andi-content.ts` reads literal data
from the JavaScript syntax trees at compile time. The browser receives
the compiled story, rules and assets. It never runs Andi's scripts.

## Text

`src/font/font-file.ts` owns the HarfBuzz face, coverage and font metrics.
`src/text/measure.ts` shapes each style and timing run within a word.
Layout uses advances and offsets. Splitting a word across lines reshapes
both parts. A ligature reveals as a single cluster. The renderer positions
the SVG outlines for the shaped glyph IDs once and changes visibility
during typing. Canvas measurement is gone.

The drawing probe ran the same text at 1280 × 720 in all six themes and
three browsers. Natural-width spans failed 12 width checks in Orbitron
and one in Bangers per browser. In Chromium the Orbitron Y occupied
19.354 screen pixels for a 16.488 pixel advance. SVG passed all 18 probes.
The audit checks outlines, rectangles and word positions. It measures
native text at 32× and scales back to stage pixels to limit rounding.
Every theme and browser uses a 0.25 pixel tolerance.

Righteous stores the `Yo` adjustment in its TrueType `kern` table.
HarfBuzz returned the unadjusted advances of 1270 and 1186 font units.
The shaper reads the horizontal format 0 pairs from the same face and
splits the −41 units between the advances, offsetting the second outline.
HarfBuzz handles OpenType glyph positioning (GPOS). See
[the drawing decision](decisions.md#shaping-and-drawing) for details.
The word and line breaking rules target the game's left-to-right text.

`npm run check` runs the same WebAssembly and font data in Node. The
disk build embeds the font bytes and WebAssembly. Over HTTP the game
downloads the selected theme's fonts in parallel. Once the set is
ready, the engine registers the faces in theme order with HarfBuzz and
the browser. Delaying Press Start 2P in WebKit verified that the symbols
face waits for the primary face. Browser registration supports the
independent native paragraph comparison.

## Modules

`src/modules/runtimes.ts` registers the four runtimes. The shared
`interactive` function connects the schema, saved state, inputs, clock
and scene transitions. Each module returns a screen for the existing
stage and text renderer. The stage reserves space for six controls,
a title and two log messages. Battle messages appear in full. A save
includes the random seed and active module state. Loading a phase 2
save at a pending module starts that interaction.

| Module | Scenes | Behaviour |
| --- | ---: | --- |
| Battle | 14 | Eight regular encounters, five coffee variants and a heal action in `dnd_group_dancing`. Health, mana and limit charge carry between encounters. |
| Quiz | 2 | Each question has a timer. A wrong answer or timeout ends the quiz. Previously answered questions mark the correct answer on replay. |
| Tarot | 3 | Draw one card for a missing requirement and two other distinct cards. Shuffle, reveal in order, then show the hint. A prepared player goes to `ready_target`. |
| Memory | 1 | On replay, show two lines for each newly remembered key item or skill. An empty queue goes straight to `wake_up`. |

The battle reducer in `src/modules/battle/rules.ts` handles attack rolls,
critical hits, fumbles, skills, rest, guard, items, summons, status effects,
terrain, passives, stagger, phase changes and limit breaks. Enemies
announce special attacks with a countdown. Menu navigation leaves the
turn and random seed alone. The tests exercise rules and destinations
through the reducer, including saving and replaying a live fight.

## Andi decisions

Two changes in the game adapter make ending routes possible.

- `jk_r5_roll` compares a two-sided roll with a threshold of 1. Both
  faces passed the source threshold of 2 and chose Johannes. Splitting
  the outcomes opens the route to `karl_defeat`.
- The checkout grants Charcoal before Floristic Knowledge and Charcoal
  persisted across runs. Coal Dust now spends Charcoal and two mana
  points through the Items menu, with a five-turn item cooldown. The
  label states the cost. Spending it opens `ending_bbq_nocharcoal`.

Where the game data and JavaScript tests differed, the reducer uses
the following rules.

- The player configuration gives 42 health, 10 mana, armour class 11,
  a +3 attack bonus, a d8 weapon and a 3d8 limit break. The separate
  catalogue describes three 2d6 hits. The active player configuration
  determines the move. Limit charge caps at 10 and gains 5 for dealing
  damage or 8 for taking it. A limit strike consumes its charge.
- Guard halves incoming damage for the current round with a two-round
  cooldown. This follows the combat tuning. The test double counted
  two incoming attacks.
- Effects start ticking on the target's next action. This gives each
  effect its declared duration. Confusion uses the status table's 40%
  chance and 5% of maximum health rounded up. The old handler rolled
  one to five damage.
- Learning Smile unlocks Charming Smile. The source scenes grant the
  skill and leave `can_smile` unset. The scenes declare no summon
  command, so the battle menu offers Office Intern and Sentient Keyboard
  once each per fight, with one active ally at a time.

The implementation covers the encounters declared in Markdown.
Standalone inventory, quick-time events and overworld have no scene
declarations. The alternate Pokémon and Expedition 33 interfaces,
animated dice, taunts and phase music transitions remain outside the
implemented encounter screen. Only `BOSS_TIME.mp3` is present among
the three named phase tracks.

## Battle simulations

`tests/unit/battle.test.ts` runs seeds 1 through 1,000 per enemy. The
four policies rest, guard announced attacks, use Charming Smile, or
attack. The three attacking policies spend full limit charge. Every
turn must advance, health and resources must stay in bounds, and each
fight must finish. The policy mix includes deliberate losses, so these
counts measure reachability.

| Enemy | Wins | Losses | Longest fight in rounds |
| --- | ---: | ---: | ---: |
| agnes_hr | 749 | 251 | 23 |
| anna | 676 | 324 | 25 |
| dnd_group | 474 | 526 | 20 |
| johannes | 724 | 276 | 34 |
| karl | 703 | 297 | 27 |
| manu | 729 | 271 | 13 |
| michi | 505 | 495 | 22 |
| stefan | 60 | 940 | 23 |

## Playthroughs

[The route fixtures](../tests/support/routes.ts) specify the seed and
zero-based button sequence for each run. Each path starts at the intro
and runs at 1280 × 720 and 390 × 844. Presses include menu selections
and Play again. Earlier endings are listed in visit order by row number.

| # | Theme | Seed | Presses | Earlier endings | Final scene |
| ---: | --- | ---: | ---: | --- | --- |
| 1 | nes | 1 | 4 |  | `GIS_ending` |
| 2 | dos | 1 | 9 |  | `coffee_end_bad` |
| 3 | 80s | 1 | 13 |  | `squirrel_police_ending` |
| 4 | cyberpunk | 1 | 23 |  | `ending_early_exit` |
| 5 | 70s | 1 | 8 |  | `ending_quiz_fail_moritz` |
| 6 | dragonball | 1 | 32 |  | `AGNES_defeat` |
| 7 | nes | 1 | 34 |  | `ANNA_defeat` |
| 8 | dos | 1 | 33 |  | `MANU_defeat` |
| 9 | 80s | 1 | 50 |  | `MICHI_defeat` |
| 10 | cyberpunk | 1 | 54 |  | `karl_defeat` |
| 11 | 70s | 2 | 57 |  | `johannes_defeat` |
| 12 | dragonball | 1 | 43 |  | `dnd_group_defeat` |
| 13 | nes | 1 | 39 |  | `STEFAN_defeat` |
| 14 | dos | 18 | 55 |  | `ending_quiz_fail_siegrun` |
| 15 | 80s | 2 | 70 | 4 | `ending_bbq_nosmile` |
| 16 | cyberpunk | 2 | 94 | 4, 4 | `ending_bbq_noflora` |
| 17 | 70s | 2 | 103 | 4, 15 | `ending_bbq_flora_noknowledge` |
| 18 | dragonball | 28 | 127 | 4, 15 | `ending_bbq_flora_knowledge_nomagglass` |
| 19 | nes | 28 | 225 | 4, 15, 18, 4 | `ending_bbq_charcoal_nolighter` |
| 20 | dos | 31 | 227 | 4, 15, 18, 4 | `ending_bbq_nocharcoal` |
| 21 | 80s | 28 | 228 | 4, 15, 18, 4 | `ending_bbq_charcoal_lighter_nobeer` |
| 22 | cyberpunk | 28 | 248 | 4, 15, 18, 4 | `credits` |

The paths visit 123 distinct scenes. Four of the 20 module scenes use
direct fixtures for coverage. These are `AGNES_battle_coffee`,
`MICHI_battle_coffee`, `STEFAN_battle_coffee` and
`dnd_group_battle_coffee`. The last has no incoming path from the start
scene. Reducer tests take both destinations of all 13 encounters through
menu inputs. Browser tests open the 20 scenes directly in both
orientations and check slot positions and text bounds on interactive
screens. The heal and an empty memory queue advance automatically.

## Verification

Run the following from the repository root with the sibling checkout
available. Playwright defaults to four workers. Keep that limit on this
machine. The preview server uses `SW_E2E_PORT` and closes after the run.

```powershell
npm test
npx tsc --noEmit
npx eslint .
npm run build
$env:SW_E2E_PORT = '47329'
npm run test:e2e -- --workers=4
npm run test:e2e:summary
```

All 353 unit tests in 22 files passed. TypeScript, ESLint and the build
passed. The Node check covered 744 texts across six themes with zero
fit errors. A unit test also checks the generated titles, buttons and
messages on the routes and the fully equipped battle menus in both
orientations. The compiler reports 16 story warnings about scene names,
flags, an unreachable scene and unused ending fields. Vite reports the
embedded bundle size and externalizes the Node `module` import in
harfbuzzjs for the browser.

| Browser | Tests | Matrix cells | Max. distance (stage px) | Native paragraphs identical | Paths | Endings | Audit failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium | 140/140 | 24/24 | 0.000 | 4,944/4,944 | 44/44 | 22/22 | 0 |
| Firefox | 140/140 | 24/24 | 0.004 | 4,944/4,944 | 44/44 | 22/22 | 0 |
| WebKit | 140/140 | 24/24 | 0.031 | 4,944/4,944 | 44/44 | 22/22 | 0 |

The story matrix crosses the six themes in the table above with
1920 × 1080, 1280 × 720, 390 × 844 and 844 × 390. Each cell has a
separate stress test. The story totals per browser cover 9,984 blocks,
11,016 pages, 1,611,700 frames, 1,567,636 clusters, 308,432,578 rectangle
checks and 256,769 words. The native line break comparison covers 412
plain paragraphs per theme in both playthrough windows.

The playthrough audit counts repeat visits. Per browser it covers 6,461
story pages and 2,730 occupied log slots across 1,007,349 frames and
197,065,584 rectangle checks. The log count includes 1,892 battle
messages, 576 tarot messages, 180 memory lines and 82 quiz questions.
These are observations, including messages still on screen when a menu
opens. The audit checks each frame of story typing at 60 Hz and checks
each instant log message on display and for three further frames.

## Phase 4

1. Port the remaining 13 Andi themes with their fonts and licences.
   Run the same coverage, fit, native paragraph and four-window checks.
   Check the size of the embedded fonts in the disk build as the theme
   count grows.
2. Polish the game screen in both orientations. Focus on the battle
   health and intent display, feedback for damage and status changes,
   sprite transitions and audio. Keep control geometry and both message
   slots fixed. Check focus rings and shadows at the stage edges.
3. Review the Karl and Charcoal rules against the intended story and
   decide where the unlinked coffee encounter belongs. Keep the two
   affected ending routes as acceptance tests.
