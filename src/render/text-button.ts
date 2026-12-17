import { icon, type icons } from './icons.ts';
import type { TextSlot } from '../stage/geometry.ts';
import type { Page } from '../text/index.ts';
import { TextSlotView } from './text-slot-view.ts';

/**
 * A button in a fixed slot whose label is a laid-out page. Its box never
 * changes; a button without a label is hidden in place.
 */
export class TextButton {
  readonly view: TextSlotView;
  #onPress: (() => void) | null = null;

  constructor(parent: HTMLElement, slot: TextSlot, name: string) {
    this.view = new TextSlotView(parent, slot, { name, cursor: false });
    const { element } = this.view;
    element.setAttribute('role', 'button');
    element.tabIndex = 0;
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (element.getAttribute('aria-disabled') !== 'true') this.#onPress?.();
    });
    this.hide();
  }

  /** Shows the button with a label and what pressing it does. */
  show(label: Page, onPress: () => void): void {
    this.view.show(label);
    this.view.reveal(label.glyphCount);
    this.view.setShown(true);
    this.#onPress = onPress;
  }

  showIcon(key: keyof typeof icons, name: string, press: () => void): void {
    const { element } = this.view;
    if (!element.querySelector('.sw-icon')) icon(element, key);
    element.setAttribute('aria-label', name);
    element.title = name;
    this.view.setShown(true);
    this.#onPress = press;
  }

  hide(): void {
    this.view.setShown(false);
    this.#onPress = null;
  }

  setPressed(pressed: boolean): void {
    this.view.element.setAttribute('aria-pressed', String(pressed));
  }

  setDisabled(disabled: boolean): void {
    this.view.element.setAttribute('aria-disabled', String(disabled));
    this.view.element.tabIndex = disabled ? -1 : 0;
  }
}
