import { TextButton } from '../render/text-button.ts';
import type { TextSlot } from '../stage/geometry.ts';
import type { Page } from '../text/index.ts';
import { BATTLE_STYLES, type BattleStyle, type GameLayout } from './layout.ts';

interface MenuActions {
  save(slot: string): void;
  load(slot: string): void;
  has(slot: string): boolean;
  select(style: BattleStyle): void;
  close(): void;
}

export function systemMenu(root: HTMLElement, layout: GameLayout, actions: MenuActions, label: (text: string, slot: TextSlot) => Page) {
  const panel = document.createElement('div');
  panel.className = 'sw-menu';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Save, load and battle style');
  panel.setAttribute('aria-modal', 'true');
  panel.addEventListener('click', actions.close);
  root.append(panel);
  const files = layout.files.map((slot, i) => new TextButton(panel, slot, 'file-' + i));
  const modes = layout.modes.map((slot, i) => new TextButton(panel, slot, 'mode-' + i));
  const close = new TextButton(panel, layout.hud.menu, 'close');
  function open(style: BattleStyle, saved?: string) {
    close.showIcon('close', 'Close', actions.close);
    files.forEach((button, i) => {
      const key = String(1 + Math.floor(i / 3));
      const column = i % 3;
      const full = actions.has(key);
      const text = column === 0 ? 'Slot ' + key : column === 1 ? saved === key ? 'Saved' : 'Save' : full ? 'Load' : 'Empty';
      button.setDisabled(!column || (column === 2 && !full));
      button.show(label(text, layout.files[i] as TextSlot), () => {
        if (column === 2) actions.load(key);
        else {
          actions.save(key);
          open(style, key);
        }
      });
    });
    Object.entries(BATTLE_STYLES).forEach(([key, text], i) => {
      const mode = modes[i] as TextButton;
      mode.show(label(text, layout.modes[i] as TextSlot), () => actions.select(key as BattleStyle));
      mode.setPressed(key === style);
    });
    if (!saved) close.view.element.focus();
  }
  return { open, hide() { [...files, ...modes, close].forEach(b => b.hide()); } };
}
