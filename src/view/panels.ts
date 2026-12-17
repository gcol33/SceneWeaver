import type { ModuleScreen } from '../game/context.ts';
import { TextButton } from '../render/text-button.ts';
import { TextSlotView } from '../render/text-slot-view.ts';
import type { GameLayout } from './layout.ts';

type Panel = keyof GameLayout['panels'];

/** Each panel keeps its own fixed rectangles. Only the active one owns the input and log names. */
export function modulePanels(root: HTMLElement, layout: GameLayout) {
  function create(key: Panel) {
    const { controls, log } = layout.panels[key];
    const buttons = controls.map((slot, i) => new TextButton(root, slot, key + '-control-' + i));
    const messages = log.map((slot, i) => new TextSlotView(root, slot, { name: key + '-log-' + i, cursor: false }));
    const slots = [...buttons.map(b => b.view), ...messages];
    const names = slots.map(view => String(view.element.dataset.slot).slice(key.length + 1));
    function activate(active: boolean) {
      slots.forEach((view, i) => {
        view.element.dataset.slot = (active ? '' : key + '-') + names[i];
        view.setShown(false);
      });
    }
    activate(key === 'battle');
    return { key, controls: buttons, log: messages, activate };
  }
  const battle = create('battle');
  const quiz = layout.panels.quiz.controls === layout.controls ? battle : create('quiz');
  const cards = layout.panels.cards.controls === layout.controls ? battle : create('cards');
  let current = battle;
  return {
    get current() { return current; },
    select(screen: ModuleScreen | null) {
      const next = screen?.cards && screen.buttons.length === 1 ? cards
        : screen && !screen.battle && screen.buttons.length === 3 ? quiz : battle;
      if (current === next) return false;
      current.activate(false);
      current = next;
      current.activate(true);
      return true;
    },
  };
}
