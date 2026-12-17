import type { Memory } from './schema.ts';
import { interactive, proceed } from '../interactive.ts';

interface Recap {
  remembered: string[];
  queue: string[];
  line: number;
}

export const memoryRuntime = interactive<Recap, Memory>({
  id: 'memory',
  action: 'memory_chain',
  initial: previous => ({ remembered: previous?.remembered ?? [], queue: [], line: 0 }),
  start({ remembered }, data, { inventory }, { story }) {
    const memories = story.content?.MEMORY_DATA as Record<string, unknown>;
    const queue = [...inventory.keyItems, ...inventory.skills].filter(name => memories[name] && !remembered.includes(name));
    return {
      slice: { remembered: [...remembered, ...queue], queue, line: 0 },
      target: queue.length ? undefined : data.fallback,
    };
  },
  screen({ queue, line }, _data, _run, { story }) {
    const name = queue[0] as string;
    const memories = story.content?.MEMORY_DATA as Record<string, { text: [string, string] }>;
    const [first, second] = (memories[name] as { text: [string, string] }).text;
    const cards = story.content?.tarotCards as { hasItem?: string; hasSkill?: string; image: string }[];
    const card = cards.find(c => c.hasItem === name || c.hasSkill === name);
    return { title: name, cards: card ? ['', 'assets/tarot/' + card.image] : [], log: [first, line ? second : ''], buttons: [proceed] };
  },
  select(slice, _input, data) {
    if (!slice.line) return { slice: { ...slice, line: 1 } };
    const queue = slice.queue.slice(1);
    return { slice: { ...slice, line: 0, queue }, target: queue.length ? undefined : data.fallback };
  },
});
