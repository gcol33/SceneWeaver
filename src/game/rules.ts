import type { Choice, Effect, Requirement, Scene, Term } from '../story/types.ts';
import type { Inventory, RunState } from './state.ts';

function withName(sorted: readonly string[], name: string): readonly string[] {
  return sorted.includes(name) ? sorted : [...sorted, name].sort();
}

function withoutName(sorted: readonly string[], name: string): readonly string[] {
  return sorted.includes(name) ? sorted.filter((entry) => entry !== name) : sorted;
}

export function hasFlag(run: RunState, flag: string): boolean {
  return run.flags.includes(flag) || run.keyFlags.includes(flag);
}

export function hasItem(inventory: Inventory, item: string): boolean {
  return inventory.keyItems.includes(item) || (inventory.consumables[item] ?? 0) > 0;
}

function holds(terms: readonly Term[], has: (name: string) => boolean): boolean {
  return terms.every((term) => has(term.name) !== term.negated);
}

export function meets(run: RunState, requirement: Requirement): boolean {
  return (
    holds(requirement.flags, (flag) => hasFlag(run, flag)) &&
    holds(requirement.items, (item) => hasItem(run.inventory, item)) &&
    holds(requirement.skills, (skill) => run.inventory.skills.includes(skill))
  );
}

/** Removes one of an item: a consumable loses one count, a key item is taken away. */
function removeItem(inventory: Inventory, item: string): Inventory {
  const count = inventory.consumables[item] ?? 0;
  if (count > 1) return { ...inventory, consumables: { ...inventory.consumables, [item]: count - 1 } };
  if (count === 1) {
    const consumables = Object.fromEntries(Object.entries(inventory.consumables).filter(([name]) => name !== item));
    return { ...inventory, consumables };
  }
  return { ...inventory, keyItems: withoutName(inventory.keyItems, item) };
}

export function applyEffect(run: RunState, effect: Effect): RunState {
  switch (effect.kind) {
    case 'setFlag':
      return { ...run, flags: withName(run.flags, effect.flag) };
    case 'clearFlag':
      return { ...run, flags: withoutName(run.flags, effect.flag) };
    case 'setKeyFlag':
      return { ...run, keyFlags: withName(run.keyFlags, effect.flag) };
    case 'addItem': {
      const { inventory } = run;
      if (effect.itemKind === 'key') {
        return { ...run, inventory: { ...inventory, keyItems: withName(inventory.keyItems, effect.item) } };
      }
      const count = (inventory.consumables[effect.item] ?? 0) + effect.count;
      return { ...run, inventory: { ...inventory, consumables: { ...inventory.consumables, [effect.item]: count } } };
    }
    case 'removeItem':
      return { ...run, inventory: removeItem(run.inventory, effect.item) };
    case 'addSkill':
      return { ...run, inventory: { ...run.inventory, skills: withName(run.inventory.skills, effect.skill) } };
  }
}

export function applyEffects(run: RunState, effects: readonly Effect[]): RunState {
  return effects.reduce(applyEffect, run);
}

/** The choices on offer in a run: the presented or the scene's own, those whose requirements hold. */
export function offeredChoices(run: RunState, scene: Scene): Choice[] {
  return (run.presented ?? scene.choices).filter((choice) => meets(run, choice.requires));
}
