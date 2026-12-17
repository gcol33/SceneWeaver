import type { Tarot } from './schema.ts';
import { randomIndex } from '../../game/rng.ts';
import { hasItem } from '../../game/rules.ts';
import { interactive, proceed } from '../interactive.ts';

interface Card {
  name: string;
  image: string;
  hasSkill?: string;
  hasItem?: string;
  flavor: string;
  hint: string;
}

interface Reading {
  cards: Card[];
  revealed: number;
  hint: string;
}

export const tarotRuntime = interactive<Reading, Tarot>({
  id: 'tarot',
  action: 'draw_tarot',
  initial: () => ({ cards: [], revealed: 0, hint: '' }),
  start(slice, data, { inventory, rngSeed }, { story }) {
    const deck = story.content?.tarotCards as Card[];
    const missing = deck.filter(card => card.hasSkill ? !inventory.skills.includes(card.hasSkill) :
      !hasItem(inventory, card.hasItem as string));
    if (!missing.length) return { slice, target: data.ready_target };
    const draw = (pool: Card[]) => {
      const pick = randomIndex(rngSeed, pool.length);
      rngSeed = pick.seed;
      return pool.splice(pick.index, 1)[0] as Card;
    };
    const primary = draw(missing);
    const rest = deck.filter(card => card !== primary);
    const spread = [primary, draw(rest), draw(rest)];
    const cards = Array.from({ length: 3 }, () => draw(spread));
    return { slice: { cards, revealed: 0, hint: primary.hint }, run: { rngSeed } };
  },
  screen({ cards, revealed, hint }, _data, _run, { story }) {
    const current = cards[revealed - 1];
    return {
      title: 'Tarot',
      cards: cards.map((card, index) => index < revealed ? card.image : story.content?.cardBack as string),
      log: revealed > cards.length ? [story.content?.reader as string, hint] : [current?.name ?? 'Three cards lie face down.', current?.flavor ?? ''],
      buttons: [revealed < cards.length ? { label: 'Click to reveal', input: 'next' } : proceed],
    };
  },
  select(slice, _input, data) {
    return slice.revealed > slice.cards.length ? { slice, target: data.target }
      : { slice: { ...slice, revealed: slice.revealed + 1 } };
  },
});
