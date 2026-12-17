# SceneWeaver

A markdown-first visual novel engine for the browser. The engine decides where
every glyph goes, once, as data; the browser only draws what the engine placed.
The design is in [docs/architecture.md](docs/architecture.md).

## Status

The Andi game runs from the sibling checkout at `../andi-escape-from-rennweg`.
All 139 scenes compile, including battles, quizzes, tarot and memory recaps.
HarfBuzz shapes the text in Node and in the browser. The browser draws
the shaped outlines as SVG. See [the phase 3 handover](docs/handover-phase3.md).

## Commands

```
npm install
npx playwright install chromium firefox webkit
npm run dev        # the game at http://localhost:5173, recompiled when a scene file changes
npm run compile    # compile the story and print every diagnostic (Node only)
npm run check      # compile and check text fit for every theme in Node
npm test           # unit tests
npm run test:e2e   # browser tests in Chromium, Firefox and WebKit
npm run build      # typecheck, check, static site in dist/ that opens from disk
```

Set `SW_ANDI_ROOT` to use a checkout of the game in another place.

Keys: Space, Enter or click goes on, 1 to 9 takes a choice, Backspace goes
back. URL parameters: `theme=<id>`, `seed=<n>`, `fresh` (ignore the autosave).

## Fonts

The fonts in `public/fonts/` are under the SIL Open Font License; each licence
file sits beside them.
