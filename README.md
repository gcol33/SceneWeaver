# SceneWeaver

SceneWeaver turns Markdown scenes into a browser game. HarfBuzz shapes each page before the first letter appears. Revealing text leaves the other glyphs in place.

## Try The Wind Post

Run these commands with Node 24 and npm. The example in [example/](example/) includes choices, flags, inventory, a timed quiz, a reading, a battle and a memory on replay.

    npm ci
    npx playwright install chromium firefox webkit
    npm run dev
    npm test
    npm run lint
    npm run build
    npm run test:e2e
    npm run test:e2e:summary

Space, Enter or a click advances the story. Number keys select choices. Backspace goes back. Use the palette to cycle through 19 themes. URL parameters include `fresh`, `seed`, `theme` and `scene`. Scene previews use session storage.

## Make a game

Install a Git revision with `npm install --save-exact github:gcol33/SceneWeaver#<commit>`. Use the development dependencies in package.json for Vite, Vitest and Playwright. npm runs prepare to compile JavaScript and type declarations and include the stage styles. The package ships the fonts and licences.

Define a Game as in [example/game.ts](example/game.ts). Point root at the directory containing scenes and assets. Use the [HTML entry](index.html) and export `gameConfig(game)` from vite.config.ts. Run `vite` to watch scenes or `vite build` for a static dist directory. URLs are relative to the page, including under a project subdirectory. The standalone build also opens from disk.

The package root exports the compiler, Vite plugin, module runtimes and themes. The `sceneweaver/testing` subpaths expose route replay, glyph and native layout checks, background coverage and panel stability. [The example suite](tests/e2e/example.spec.ts) shows how to register them. See [architecture](docs/architecture.md) for the rendering model.

## Fonts

Each bundled font has its SIL Open Font License in public/fonts.
