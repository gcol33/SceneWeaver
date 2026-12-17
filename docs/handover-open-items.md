# SceneWeaver and Andi handover

SceneWeaver lives on `main`. [Andi](https://github.com/gcol33/andi-escape-from-rennweg) stays on `master`. Both checkouts contain local commits. Publishing and the Pages settings change belong to the coordinator.

## Publish in this order

1. In SceneWeaver run `git push origin main`. Keep the commit history so GitHub can fetch the exact tested engine revision.
2. In Andi, verify the dependency after the push. The manifest and lock already pin `github:gcol33/SceneWeaver#922cbec539da1e07a756696d9873634f99dae9ae`. Use a fresh cache and normal Git configuration. In PowerShell, run

       npm ci --cache (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
       npm run lint
       npm test
       npx playwright install chromium
       npm run test:e2e -- --project=chromium --workers=4

   To refresh the pin from GitHub after publication, run `npm install --save-exact github:gcol33/SceneWeaver#922cbec539da1e07a756696d9873634f99dae9ae`. Review and commit any resulting changes to `package.json` and `package-lock.json` together. If the engine history is rewritten, substitute the published SHA and repeat the tests before deploying.
3. In the Andi repository, open Settings → Pages → Build and deployment → Source and select **GitHub Actions**. Switch before the game push so Pages serves the build artifact.
4. In Andi run `git push origin master`. Check the **Test and deploy Andi** workflow, then open the [game](https://gillescolling.com/andi-escape-from-rennweg/) and [editor](https://gillescolling.com/andi-escape-from-rennweg/editor/). Try a theme change and a music control.

The [workflow](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/.github/workflows/build-and-deploy.yml) uses Node.js 24 on Ubuntu. It installs the lockfile, lints, runs Vitest and installs Chromium with system dependencies. Playwright builds the site with strict TypeScript and serves it under `/andi-escape-from-rennweg/`. The workflow uploads the tested `dist/` with `actions/upload-pages-artifact`. The dependent deployment job uses `actions/deploy-pages` with Pages write and identity token permissions. Firefox and WebKit run locally. The live deployment and a download from the public GitHub revision remain unverified until the push.

## Battle music

[Music provenance and exact FFmpeg commands](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/music.md) accompany `tools/music.mjs`. The script reads `assets/music/BOSS_TIME.mp3`, encodes both tracks and checks duration, integrated loudness and decoded true peak.

| Track | Tempo | Pitch | Seconds | LUFS | dBTP |
|---|---:|---|---:|---:|---:|
| Original | 1.00 | Original | 169.960 | −12.6 | +0.3 |
| INTENSE | 1.12 | Original | 151.753 | −12.0 | −1.5 |
| FINAL | 1.20 | +1 semitone | 141.636 | −12.1 | −1.3 |

The source stays unchanged. Both derived files have headroom and differ by at most 0.6 loudness units from the source. Andi registers the phase cues from `content.json` in `andi-content.ts`. The battle test checks the phase and selected cue after each threshold. The browser test plays through both thresholds, checks the looping audio element's source and waits for playback time to advance.

## Story

The [scene evidence](https://github.com/gcol33/andi-escape-from-rennweg/blob/master/docs/scenes.md) gives the source lines and commits for the 16 diagnostics. Paths there refer to Andi at `9b366be`. The original JavaScript, generated story and obsolete build tools are available in that revision.

- The filename now matches `AGNES_battle`. The cat markers, `jk_seen_3` and `quiz_moritz_complete` had writes alone. The encounters, `jk_battle_done` and the Flora Book carry the relevant progress.
- The Beer item drives the tarot and barbecue checks. Elevator readiness is checked on every visit. This accounts for removal of `has_beer` and `met_franz`.
- The cellar sets the D&D destination and clears the others. Investigating the voices uses `jk_return`. Winning either encounter persists the victory marker, so the next visit reaches the champion dialogue. Offering the Coffee Mug starts the half-health encounter.
- The original choice screens continued to credits without showing the ending overlay. The unused fields are gone. The d2 threshold of 1 in `jk_r5_roll.md` preserves the adapter's two possible outcomes.
- The compiler accepts all 139 scenes with zero diagnostics. The 22 original endings remain reachable. A 23rd route covers coffee, victory, replay and the rematch.

## Package and editor

npm runs `prepare` on Git installation. TypeScript emits JavaScript and declarations, and the style script copies styles into `lib/`. The package ships `lib/` and `public/` including fonts and licences. The root exports game definitions, compiler, Vite integration, themes and module runtimes. The testing subpaths expose route replay, glyph audit, layout, coverage and jitter checks. See [the package guide](../README.md) and [example](../example/).

The Wind Post has seven scenes, two endings and routes exercising all five modules. Andi owns its scene files, game data, art framing, test fixtures, routes, contact sheets and historical captures. The game and editor use relative URLs. The editor reads Markdown through the engine's parser and keeps nested actions in the metadata field. All 139 files compile identically after an editor round trip. Save keeps a browser copy. Download writes Markdown to put in `scenes/`. A browser with directory access can also write there directly. Preview opens the compiled scene with session storage. The graph lives at `editor/node_editor.html`.

## Verification

I used Node.js 24.15.0 and npm 11.13.0 on Windows. The browser suites ran sequentially with four workers. Both projects passed strict TypeScript, ESLint, Vitest and production builds. Andi checked 950 texts and The Wind Post checked 76 across 19 themes, with zero fit errors.

| Repository | Unit | Chromium | Firefox | WebKit | Browser total |
|---|---:|---:|---:|---:|---:|
| SceneWeaver | 311 | 222 | 222 | 222 | 666 |
| Andi | 89 | 323 | 323 | 323 | 969 |

| Story audit | Browser | Frames | Glyph rectangles | Failures |
|---|---|---:|---:|---:|
| SceneWeaver | chromium | 18,442 | 617,170 | 0 |
| SceneWeaver | firefox | 18,442 | 617,170 | 0 |
| SceneWeaver | webkit | 18,442 | 617,170 | 0 |
| Andi | chromium | 5,119,028 | 812,050,748 | 0 |
| Andi | firefox | 5,119,028 | 812,050,748 | 0 |
| Andi | webkit | 5,119,028 | 812,050,748 | 0 |

The text audit covers 19 themes at four window sizes per browser. The Andi playthrough suite runs each route in landscape and portrait. The site checks cover all 84 asset responses and media types, all 19 theme selections, opening the game from disk, and editing, downloading and importing Markdown in the deployed editor.

I ran `npm ci` in a fresh Andi clone with an empty npm cache using a local Git URL for `8dd822b`. This clone served the full Andi suite. I installed the final GitHub pin in another fresh clone with a process-local Git URL rewrite pointing at the local engine checkout. The later engine commits moved historical media and extended the example tests. I compared the installed package and both complete site builds byte for byte. They matched. I also observed an open browser reload with the changed scene text after editing a temporary clone. The original checkouts retain their Git remotes.

## Changes

### SceneWeaver before this handover

- c634f91 Read hero, abilities, phase art and card presentation from game data
- a58d578 Package the Vite build, runtime, fonts and reusable acceptance harness
- 02a7788 Exercise every runtime and theme in The Wind Post example
- 932ceec Keep Node loading out of browser builds and check fits during production builds
- 6a8cc4b Share choice parsing with editors and support isolated previews and sprite scaling
- 8dd822b Expose stage coverage checks and document the game package
- 5c4e6b0 Link historical game captures in the game repository
- 922cbec Exercise core skill grants and panel stability in the example game

### Andi

- 5f61140 Derive and meter both Stefan phase tracks
- 179195f Restore basement routing and coffee and clear unused scene fields
- 594fbb8 Retire the JavaScript game, story compiler and legacy tests
- 953fa43 Run Andi on the pinned SceneWeaver package with game-owned data and acceptance routes
- 4dd32d7 Build the Markdown editor and graph with the game and test every scene round trip
- 800cb3e Check the Pages site and editor before deploying the tested build
- 20f0959 Keep Andi reference captures and theme contact sheets alongside the game
- 3090555 Align the extracted geometry and save checks with the game suite
- 7d1ffcb Pin SceneWeaver to GitHub revision 922cbec
- 4a95025 Distinguish current scene instructions from archived contributor material
