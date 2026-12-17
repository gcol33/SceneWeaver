import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { screens, present, windows } from '../tests/support/screens.ts';
import { THEMES } from '../src/theme/themes.ts';
import { serveFolder } from './static-server.ts';

const output = 'docs/media/phase4';
const server = await serveFolder(resolve('dist'));
const browser = await chromium.launch();

function sheet(name: string, captures: string[][]) {
  const tiles = screens.map((_, i) => '<section>' + captures.map(row => row[i]).join('') + '</section>');
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>SceneWeaver · ${name}</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:12px;background:#1a1b1e;display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
section{display:grid;grid-template-columns:1280fr 333fr;gap:4px;align-items:center}
button{border:0;background:transparent;padding:0;cursor:zoom-in}
img{display:block;width:100%}
button:focus-visible{outline:2px solid white;outline-offset:1px}
dialog{background:#000;padding:0;border:0;cursor:zoom-out;max-width:100vw;max-height:100dvh}
dialog::backdrop{background:#050506ec}
dialog img{width:auto;max-width:100vw;max-height:100dvh}
@media(max-width:980px){body{grid-template-columns:1fr}}
</style>
${tiles.join('\n')}
<dialog></dialog>
<script>
const dialog=document.querySelector('dialog')
dialog.onclick=()=>dialog.close()
for(const button of document.querySelectorAll('button'))button.onclick=()=>{
  dialog.replaceChildren(button.firstChild.cloneNode())
  dialog.showModal()
}
</script></html>`;
}

try {
  mkdirSync(output, { recursive: true });
  for (const { id, name } of THEMES) {
    if (process.argv[2] && process.argv[2] !== id) continue;
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.url + '/?fresh&seed=1&theme=' + id);
    await page.waitForFunction(() => window.sceneweaver);
    const captures: string[][] = [];
    for (const viewport of windows) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(w => window.sceneweaver?.stage.orientation === (w > 1000 ? 'landscape' : 'portrait'), viewport.width);
      const images: string[] = [];
      for (const screen of screens) {
        await page.evaluate(present, screen);
        await page.evaluate(async () => {
          await Promise.all([...document.querySelectorAll<HTMLElement>('.sw-background,.sw-card,.sw-sprite')].map(async el => {
            if (!el.style.backgroundImage) return;
            const image = new Image();
            image.src = el.style.backgroundImage.slice(5, -2);
            await image.decode();
          }));
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        });
        if (errors.length) throw new Error(errors.join('\n'));
        const data = await page.screenshot({ type: 'jpeg', quality: 94 });
        const alt = screen + ' ' + viewport.width + ' × ' + viewport.height;
        images.push('<button><img alt="' + alt + '" src="data:image/jpeg;base64,' + data.toString('base64') + '"></button>');
      }
      captures.push(images);
    }
    const file = output + '/' + id + '.html';
    writeFileSync(file, sheet(name, captures));
    await page.setViewportSize({ width: 1220, height: 900 });
    await page.goto(pathToFileURL(resolve(file)).href);
    if (await page.locator('img').count() !== screens.length * windows.length) throw new Error('Incomplete sheet');
    await page.screenshot({ path: 'test-results/sheets/' + id + '.jpg', fullPage: true, quality: 92 });
    await page.locator('button').first().click();
    await page.locator('dialog img').waitFor();
    await page.keyboard.press('Escape');
    console.log(id, captures.flat().length);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
