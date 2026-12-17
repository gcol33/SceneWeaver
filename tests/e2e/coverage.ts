import type { Page } from '@playwright/test';

/** Leave only the scene image over a backing colour, including behind every panel. */
export async function isolateArt(page: Page) {
  await page.addStyleTag({ content: `
    .sw-stage > :not(.sw-background), .sw-stage::before, .sw-stage::after,
    .sw-background::before, .sw-background::after { display: none !important }
    .sw-stage { background: var(--probe) !important }
    .sw-background { background-color: transparent !important }
  ` });
}

export async function covered(page: Page) {
  await page.evaluate(async () => {
    const { game, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
    const layer = stage.element.querySelector('.sw-background');
    const source = game.model.background;
    if (!layer || !source) throw new Error('Missing scene background');
    const image = new Image();
    image.src = 'game/' + source;
    const style = getComputedStyle(layer);
    if (style.backgroundImage !== 'url("' + image.src + '")') throw new Error('Expected ' + image.src);
    if (style.filter.includes('blur(')) throw new Error('Blurred scene background');
    await image.decode();
  });
  const paint = async (color: string) => {
    await page.evaluate(value => document.documentElement.style.setProperty('--probe', value), color);
    return page.screenshot();
  };
  const black = await paint('black');
  return black.equals(await paint('white'));
}

