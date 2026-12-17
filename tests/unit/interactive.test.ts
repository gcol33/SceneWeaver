import { expect, it } from 'vitest';
import { enterScene } from '../../src/game/flow.ts';
import { reduce } from '../../src/game/reducer.ts';
import { deserializeState, serializeState } from '../../src/game/save.ts';
import { EMPTY_INVENTORY } from '../../src/game/state.ts';
import { viewModel } from '../../src/view/view-model.ts';
import { readToEnd } from '../support/explore.ts';
import { context, press, story, visit } from '../support/modules.ts';

it('keeps the remaining quiz time across saves and loses at the deadline', () => {
  const started = visit('quiz_excursion');
  const last = reduce(started, { type: 'tick', dtMs: 14999 }, context);
  expect(last.run.scene).toBe('quiz_excursion');
  const resumed = deserializeState(serializeState(last, story), story);
  expect(reduce(resumed, { type: 'tick', dtMs: 1 }, context).run.scene).toBe('ending_quiz_fail_moritz');
  const correct = press(resumed, '1');
  expect(correct.run.modules.quiz).toMatchObject({ remaining: 15000, index: 1 });
  expect(press(press(correct, '1'), '1').run.scene).toBe('quiz_excursion_win');
});

it('shows learned answers across soft resets only', () => {
  const lost = press(visit('quiz_excursion2'), '2');
  expect(lost.run.scene).toBe('ending_quiz_fail_siegrun');
  for (const full of [true, false]) {
    const reset = reduce(lost, { type: 'restart', full }, context);
    const again = readToEnd(enterScene(reset, 'quiz_excursion2', context), context);
    expect(viewModel(again, context).choices[0]?.label.startsWith('?')).toBe(!full);
  }
});

it('recaps each new key item and skill once with both lines in order', () => {
  const inventory = { ...EMPTY_INVENTORY, keyItems: ['Lighter'], skills: ['Smile'], consumables: { Aspirin: 1 } };
  let state = visit('memory_start', 1, { inventory });
  for (const title of ['Lighter', 'Smile']) {
    const first = viewModel(state, context).screen;
    expect(first?.title).toBe(title);
    expect(first?.log[1]).toBe('');
    state = press(state, 'next');
    const second = viewModel(state, context).screen;
    expect(second?.log[0]).toBe(first?.log[0]);
    expect(second?.log[1]).toContain('remember');
    state = press(state, 'next');
  }
  expect(state.run.scene).toBe('wake_up');
  expect(enterScene(state, 'memory_start', context).run.scene).toBe('wake_up');
  expect(state.run.inventory).toEqual({ ...inventory, consumables: {} });
});

it('selects a seeded three-card spread and hints only at a missing requirement', () => {
  const inventory = { ...EMPTY_INVENTORY, keyItems: ['Beer', 'Charcoal', 'Flora Book', 'Lighter', 'Magnifying Glass'],
    skills: ['Floristic Knowledge', 'Rooftop Discovery'] };
  const reading = () => visit('FRANZ_tarot', 42, { inventory });
  let state = reading();
  expect(state).toEqual(reading());
  for (let i = 0; i < 3; i++) state = press(state, 'next');
  const cards = viewModel(state, context).screen?.cards;
  expect(new Set(cards).size).toBe(3);
  expect(cards).toContain('assets/tarot/the_sun.svg');
  state = press(state, 'next');
  expect(viewModel(state, context).screen?.log[1]).toContain('smile');
  expect(press(state, 'next').run.scene).toBe('FRANZ_tarot_result');
  const ready = visit('FRANZ_tarot', 42, { inventory: { ...inventory, skills: [...inventory.skills, 'Smile'] } });
  expect(ready.run.scene).toBe('FRANZ_impressed');
});

it('refuses inputs from another module and disabled commands without spending a roll', () => {
  const state = visit('STEFAN_battle');
  for (const module of ['memory', 'tarot', 'quiz', 'battle']) {
    expect(reduce(state, { type: 'module', module, input: 'limit' }, context)).toBe(state);
  }
});

it('resumes a save paused before a module was installed', () => {
  const started = visit('ANNA_battle');
  const paused = { ...started, run: { ...started.run, modules: {}, nextAction: 0 } };
  const loaded = deserializeState(serializeState(paused, story), story);
  expect(reduce(loaded, { type: 'relayout' }, context)).toEqual(started);
});
