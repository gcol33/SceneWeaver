import { describe, expect, it } from 'vitest';
import { applyEffect, applyEffects, hasFlag, hasItem, meets, offeredChoices } from '../../src/game/rules.ts';
import { blankRun, type RunState } from '../../src/game/state.ts';
import type { Choice, Requirement, Scene } from '../../src/story/types.ts';

const RUN = blankRun(1, {});
const term = (text: string) => ({ name: text.replace('!', ''), negated: text.startsWith('!') });
const need = (flags: string[] = [], items: string[] = [], skills: string[] = []): Requirement => ({ flags: flags.map(term), items: items.map(term), skills: skills.map(term) });
const choice = (label: string, requires: Requirement): Choice => ({ label, target: 't', requires, effects: [], sfx: null, annotations: {} });

describe('effects', () => {
  it('sets and clears flags, keeping them sorted without repeats', () => {
    let run = applyEffects(RUN, [{ kind: 'setFlag', flag: 'b' }, { kind: 'setFlag', flag: 'a' }, { kind: 'setFlag', flag: 'b' }]);
    expect(run.flags).toEqual(['a', 'b']);
    run = applyEffect(run, { kind: 'clearFlag', flag: 'a' });
    expect(run.flags).toEqual(['b']);
    expect(applyEffect(run, { kind: 'clearFlag', flag: 'zzz' }).flags).toBe(run.flags);
  });

  it('keeps key flags apart from flags', () => {
    const run = applyEffect(RUN, { kind: 'setKeyFlag', flag: 'k' });
    expect(run.keyFlags).toEqual(['k']);
    expect(run.flags).toEqual([]);
    expect(applyEffect(run, { kind: 'clearFlag', flag: 'k' }).keyFlags).toEqual(['k']);
  });

  it('adds key items once and counts consumables', () => {
    const run = applyEffects(RUN, [
      { kind: 'addItem', item: 'Lamp', itemKind: 'key', count: 1 },
      { kind: 'addItem', item: 'Lamp', itemKind: 'key', count: 1 },
      { kind: 'addItem', item: 'Coin', itemKind: 'consumable', count: 2 },
      { kind: 'addItem', item: 'Coin', itemKind: 'consumable', count: 1 },
    ]);
    expect(run.inventory).toEqual({ keyItems: ['Lamp'], consumables: { Coin: 3 }, skills: [] });
  });

  it('removing an item takes one consumable, the last of them entirely, or the key item', () => {
    let run = applyEffects(RUN, [
      { kind: 'addItem', item: 'Coin', itemKind: 'consumable', count: 2 },
      { kind: 'addItem', item: 'Lamp', itemKind: 'key', count: 1 },
    ]);
    run = applyEffect(run, { kind: 'removeItem', item: 'Coin' });
    expect(run.inventory.consumables).toEqual({ Coin: 1 });
    run = applyEffect(run, { kind: 'removeItem', item: 'Coin' });
    expect(run.inventory.consumables).toEqual({});
    run = applyEffect(run, { kind: 'removeItem', item: 'Lamp' });
    expect(run.inventory.keyItems).toEqual([]);
    expect(applyEffect(run, { kind: 'removeItem', item: 'Nothing' }).inventory).toEqual(run.inventory);
  });

  it('adds skills', () => {
    expect(applyEffect(RUN, { kind: 'addSkill', skill: 'Fly' }).inventory.skills).toEqual(['Fly']);
  });

  it('never changes the run it is given', () => {
    const frozen = Object.freeze({ ...RUN, flags: Object.freeze(['a']) as readonly string[] });
    expect(() => applyEffects(frozen, [{ kind: 'setFlag', flag: 'b' }, { kind: 'clearFlag', flag: 'a' }])).not.toThrow();
    expect(frozen.flags).toEqual(['a']);
  });
});

describe('requirements', () => {
  const run: RunState = {
    ...RUN,
    flags: ['f'],
    keyFlags: ['k'],
    inventory: { keyItems: ['Lamp'], consumables: { Coin: 2 }, skills: ['Fly'] },
  };

  it('a flag holds whether it is a flag or a key flag', () => {
    expect(hasFlag(run, 'f')).toBe(true);
    expect(hasFlag(run, 'k')).toBe(true);
    expect(hasFlag(run, 'x')).toBe(false);
  });

  it('an item is held as key item or as consumable', () => {
    expect(hasItem(run.inventory, 'Lamp')).toBe(true);
    expect(hasItem(run.inventory, 'Coin')).toBe(true);
    expect(hasItem(run.inventory, 'Rope')).toBe(false);
  });

  it('every term must hold; a negated term holds when the name is absent', () => {
    expect(meets(run, need())).toBe(true);
    expect(meets(run, need(['f', 'k', '!x'], ['Lamp', 'Coin', '!Rope'], ['Fly', '!Swim']))).toBe(true);
    expect(meets(run, need(['f', 'x']))).toBe(false);
    expect(meets(run, need(['!f']))).toBe(false);
    expect(meets(run, need([], ['Rope']))).toBe(false);
    expect(meets(run, need([], ['!Coin']))).toBe(false);
    expect(meets(run, need([], [], ['Swim']))).toBe(false);
    expect(meets(run, need([], [], ['!Fly']))).toBe(false);
  });

  it('offers the choices whose requirements hold, in order', () => {
    const scene = { choices: [choice('a', need(['f'])), choice('b', need(['x'])), choice('c', need()), choice('d', need(['!f']))] } as unknown as Scene;
    expect(offeredChoices(run, scene).map((offered) => offered.label)).toEqual(['a', 'c']);
  });

  it('offers presented choices in place of the scene own', () => {
    const scene = { choices: [choice('own', need())] } as unknown as Scene;
    expect(offeredChoices({ ...run, presented: [choice('given', need()), choice('hidden', need(['x']))] }, scene).map((offered) => offered.label)).toEqual(['given']);
  });
});
