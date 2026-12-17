import type { Encounter } from './schema.ts';
import { CHOICE_SLOT_COUNT } from '../../story/slots.ts';
import type { GameContext, ModuleScreen } from '../../game/context.ts';
import { sceneOf } from '../../story/types.ts';
import { interactive } from '../interactive.ts';
import { actions, restore, start, turn, type Fight, type Rules } from './rules.ts';

const rulesOf = (context: GameContext) => context.story.content as unknown as Rules;
type Button = ModuleScreen['buttons'][number];

function controls(fight: Fight, menu: Button[], entries: Record<string, Button[]>) {
  const buttons = fight.menu === 'main' ? menu : [...(entries[fight.menu] ?? []), { label: 'Back', input: 'main' }];
  if (buttons.length > CHOICE_SLOT_COUNT) throw new Error('Battle menu exceeds the control grid');
  return Array.from({ length: CHOICE_SLOT_COUNT }, (_, index) => buttons[index] ?? { label: '', input: '', disabled: true });
}

export const battleRuntime = interactive<Fight | null, Encounter>({
  id: 'battle',
  action: 'start_battle',
  initial: () => null,
  actions: {
    heal_player: {
      when: 'afterText',
      run(state, data, context) {
        const { run } = state;
        const fight = run.modules.battle as Fight | null;
        if (!fight) return { kind: 'continue', state };
        const battle = restore(fight, rulesOf(context), data.amount as number | null);
        return { kind: 'continue', state: { ...state, run: { ...run, modules: { ...run.modules, battle } } } };
      },
    },
  },
  start: (previous, data, _run, context) => ({ slice: start(rulesOf(context), data, previous) }),
  screen(fight, data, run, context) {
    if (!fight) throw new Error('Missing battle state');
    const rules = rulesOf(context);
    const { skills, items } = actions(rules, run);
    const foe = rules.enemies[data.enemy_id] as Rules['enemies'][string];
    const phase = foe.phases?.[fight.phase];
    const { player, enemy, mana, limit, intent, log, outcome } = fight;
    const entries: Record<string, Button[]> = {
      skill: [], item: items.map(item => ({ label: item.name, input: item.name })),
      summon: Object.values(rules.summonDefinitions).map(s => ({
        label: s.name, input: s.id, disabled: !!fight.summon || !!fight.used[s.id],
      })),
    };
    for (const skill of skills) {
      entries[skill.consumesItem ? 'item' : 'skill']?.push({
        label: skill.name + (skill.consumesItem && skill.requiresItem && skill.requiresItem !== skill.name ? ' (uses ' + skill.requiresItem + ')' : '') + (skill.manaCost ? ' ' + skill.manaCost + ' MP' : ''),
        input: skill.id, disabled: mana < skill.manaCost,
      });
    }
    const menu: Button[] = sceneOf(context.story, run.scene).choices.map(choice => {
      const input = choice.annotations.battle as string;
      const wait = input === 'defend' ? fight.guardCooldown : input === 'item' ? fight.itemCooldown : 0;
      return { input, label: choice.label + (wait ? ' (' + wait + ')' : ''), disabled: !!wait || entries[input]?.length === 0 };
    });
    menu.push({ input: 'limit', label: rules.playerConfig.limit_break.name + ' ' + limit + '/' + rules.combat.limitChargeMax, disabled: limit < rules.combat.limitChargeMax },
      { input: 'summon', label: 'Summon', disabled: entries.summon?.every(b => b.disabled) });
    const title = intent ? intent.move.skill.name + ' in ' + intent.remaining : 'Round ' + fight.turn;
    const battle = {
      turn: fight.turn, taunt: fight.taunt ?? '', rolls: fight.rolls ?? [null, null],
      hero: rules.playerConfig.name + '  ' + player.hp + '/' + player.max + ' HP   ' + mana + ' MP',
      foe: (phase?.name ?? foe.name) + '  ' + enemy.hp + '/' + enemy.max + ' HP',
      health: [player.hp / player.max, enemy.hp / enemy.max] as [number, number],
      mana: mana / rules.playerConfig.mana, stagger: enemy.stagger / foe.stagger_threshold,
    };
    const buttons = controls(fight, menu, entries);
    if (outcome) {
      buttons.forEach(b => { b.disabled = true; });
      buttons[0] = { label: outcome === 'win' ? 'Victory' : outcome === 'lose' ? 'Defeat' : 'Continue', input: 'finish' };
    }
    return { title, battle, log, buttons, music: foe.phases?.slice(0, fight.phase + 1).findLast(p => p.music)?.music,
      background: phase && fight.phase > 0 ? phase.sprite : undefined };
  },
  select(fight, input, data, run, context) {
    if (!fight) throw new Error('Missing battle state');
    if (fight.outcome) {
      const target = { win: data.win_target, lose: data.lose_target, flee: data.flee_target }[fight.outcome];
      return { slice: fight, target: target as string };
    }
    if (['main', 'skill', 'item', 'summon'].includes(input)) return { slice: { ...fight, menu: input } };
    return turn(fight, input, rulesOf(context), data, run);
  },
});
