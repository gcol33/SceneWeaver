import type { Theme } from '../theme/theme.ts';

/** Publishes a theme's colour tokens as CSS custom properties on the stage. */
export function applyThemeColors(stageElement: HTMLElement, theme: Theme): void {
  const { colors } = theme;
  stageElement.style.setProperty('--ink', colors.text);
  stageElement.dataset.theme = theme.id;
  stageElement.style.setProperty('--sw-stage', colors.stage);
  stageElement.style.setProperty('--sw-panel', colors.panel);
  stageElement.style.setProperty('--sw-panel-border', colors.panelBorder);
  stageElement.style.setProperty('--sw-accent', colors.accent);
  stageElement.style.setProperty('--sw-cursor', colors.cursor);
}
