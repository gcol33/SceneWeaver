import type { ModuleScreen } from '../game/context.ts';
import { TextSlotView } from '../render/text-slot-view.ts';
import type { TextSlot } from '../stage/geometry.ts';
import type { Page } from '../text/index.ts';
import type { GameLayout } from './layout.ts';

type Label = (text: string, slot: TextSlot) => Page;

/** Changes the content of a fixed slot without disturbing its neighbours. */
export function inscription(root: HTMLElement, slot: TextSlot, name: string, label: Label) {
  const view = new TextSlotView(root, slot, { name, cursor: false });
  view.setShown(false);
  let current: string | undefined;
  return {
    element: view.element,
    set(value?: string) {
      if (value === current) return;
      current = value;
      view.setShown(value !== undefined);
      if (value === undefined) return;
      const page = label(value, slot);
      view.show(page);
      view.reveal(page.glyphCount);
    },
  };
}

function meter(parent: HTMLElement, name: string) {
  const track = document.createElement('div');
  track.className = 'sw-meter ' + name;
  parent.append(track);
  return (value: number) => track.style.setProperty('--level', value * 100 + '%');
}

/** Cosmetic frames derive from the resolved d20. They consume no gameplay randomness. */
export function combat(root: HTMLElement, layout: GameLayout, label: Label, assetUrl: (file: string) => string) {
  const field = (slot: TextSlot, name: string) => inscription(root, slot, name, label);
  const hero = field(layout.hero, 'hero');
  const foe = field(layout.foe, 'foe');
  const health = [hero, foe].map(view => meter(view.element, 'hp'));
  const mana = meter(hero.element, 'mana');
  const stagger = meter(foe.element, 'stagger');
  const charge = meter(hero.element, 'charge');
  const playerStagger = meter(hero.element, 'player-stagger');
  const status = document.createElement('div');
  status.className = 'sw-status';
  const ally = document.createElement('div');
  ally.className = 'sw-ally';
  root.append(status, ally);
  const round = field(layout.round, 'round');
  const taunt = field(layout.taunt, 'taunt');
  const dice = layout.dice.map((slot, i) => field(slot, 'die-' + i));
  const duration = 560;
  let elapsed = duration;
  let previous: ModuleScreen['battle'];
  function draw() {
    const frame = Math.floor(elapsed / 56);
    root.style.setProperty('--flash', String(elapsed < 220 ? 0.3 * (1 - elapsed / 220) : 0));
    dice.forEach((die, i) => {
      const result = previous?.rolls[i];
      const face = result && 1 + (result - 1 + (10 - frame) * 7) % 20;
      die.set(face ? String(face) : undefined);
      die.element.style.setProperty('--angle', frame * 36 + 'deg');
    });
  }
  function finish() {
    if (elapsed === duration) return;
    elapsed = duration;
    draw();
  }
  return {
    finish,
    tick(ms: number) {
      if (elapsed === duration) return;
      elapsed = Math.min(duration, elapsed + ms);
      draw();
    },
    show(screen: ModuleScreen | null, instant: boolean) {
      const b = screen?.battle;
      if (!b && !previous) return;
      status.textContent = b?.status ?? '';
      if (b) status.title = b.status ?? '';
      ally.textContent = b?.allyName ?? '';
      ally.style.backgroundImage = b?.ally ? 'url("' + assetUrl(b.ally) + '")' : '';
      hero.set(b?.hero);
      foe.set(b?.foe);
      round.set(b ? screen?.title : undefined);
      taunt.set(b?.taunt);
      if (b) {
        health.forEach((set, i) => set(b.health[i] as number));
        mana(b.mana);
        stagger(b.stagger);
        charge(b.charge ?? 0);
        playerStagger(b.playerStagger ?? 0);
      }
      if (instant || b?.turn !== previous?.turn) {
        elapsed = !instant && b?.rolls.some(Boolean) ? 0 : duration;
        previous = b;
        draw();
      }
    },
  };
}
