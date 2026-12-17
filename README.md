# SceneWeaver

A markdown-first visual novel engine for the browser. The engine decides where
every glyph goes, once, as data; the browser only draws what the engine placed.
The design is in [docs/architecture.md](docs/architecture.md).

## Status

Phase 1: the stage and the text pipeline, with a demo that plays the text of the
Andi game under six themes.

## Commands

```
npm install
npx playwright install chromium
npm run dev        # demo at http://localhost:5173
npm test           # unit tests of the text pipeline
npm run test:e2e   # browser audit of every text block, theme and window size
npm run build      # static site in dist/, opens from disk
npm run fixtures   # re-extract fixtures/andi-blocks.json from the Andi scenes
```

Demo keys: Space or click advances, Left and Right change block, PageUp and
PageDown change scene.

## Fonts

The fonts in `public/fonts/` are under the SIL Open Font License; each licence
file sits beside them.
