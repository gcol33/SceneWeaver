# SceneWeaver

A markdown-first visual novel engine for the browser. The engine decides where
every glyph goes, once, as data; the browser only draws what the engine placed.
The design is in [docs/architecture.md](docs/architecture.md).

## Status

Phase 2: the story compiler, the game state machine with saves, and the game
screen. The Andi game (139 scenes, in the sibling checkout
`../andi-escape-from-rennweg`) compiles and plays up to the scenes that need
the battle, quiz, tarot and memory modules, which show a notice. See
[docs/handover-phase2.md](docs/handover-phase2.md).

## Commands

```
npm install
npx playwright install chromium firefox webkit
npm run dev        # the game at http://localhost:5173, recompiled when a scene file changes
npm run compile    # compile the story and print every diagnostic (Node only)
npm run check      # compile, then check text fit per theme in Chromium
npm run check:all  # the same in Chromium, Firefox and WebKit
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
