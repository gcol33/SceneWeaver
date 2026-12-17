import type { ModuleScreen } from '../game/context.ts';
import { TextButton } from '../render/text-button.ts';
import { TextSlotView } from '../render/text-slot-view.ts';
import type { GameLayout } from './layout.ts';

type Panel = keyof GameLayout['panels'];

/** Each panel keeps its own fixed rectangles. Only the active one owns the input and log names. */
export function modulePanels(root: HTMLElement, layout: GameLayout) {
  function create(key: Panel) {
    const { controls, log } = layout.panels[key];
    const buttons = controls.map((slot, i) => new TextButton(root, slot, 'control-' + i));
    const messages = log.map((slot, i) => new TextSlotView(root, slot, { name: 'log-' + i, cursor: false }));
    const slots = [...buttons.map(b => b.view), ...messages].map(view => ({ view, name: view.element.dataset.slot }));
    function activate(active: boolean) {
      slots.forEach(({ view, name }) => {
        view.element.dataset.slot = active ? name : key + '-' + name;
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
    select(kind: string, screen: ModuleScreen | null) {
      const next = screen?.cards && screen.buttons.length === cards.controls.length ? cards
        : kind === 'quiz' && screen?.buttons.length === quiz.controls.length ? quiz : battle;
      if (current === next) return false;
      current.activate(false);
      current = next;
      current.activate(true);
      return true;
    },
  };
}
