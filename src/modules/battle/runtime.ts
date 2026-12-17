import type { Encounter } from './schema.ts';
import { CHOICE_SLOT_COUNT } from '../../story/slots.ts';
import type { GameContext, ModuleScreen } from '../../game/context.ts';
import { sceneOf } from '../../story/types.ts';
import { interactive } from '../interactive.ts';
import { abilityCost, actions, restore, start, turn, type Fight, type Rules } from './rules.ts';

const rulesOf = (context: GameContext) => context.story.content as unknown as Rules;
type Button = ModuleScreen['buttons'][number];

function controls(fight: Fight, menu: Button[], entries: Record<string, Button[]>) {
  const buttons = fight.menu === 'main' ? menu : [...(entries[fight.menu] ?? []), { label: '← Back', input: 'main' }];
  if (buttons.length > CHOICE_SLOT_COUNT) {
    const start = fight.menuPage ?? 0;
    const entries = buttons.slice(0, -1);
    return [...Array.from({ length: CHOICE_SLOT_COUNT - 2 }, (_, i) =>
      entries[start + i] ?? { label: '', input: '', disabled: true }),
    { label: 'More', input: 'more' }, buttons.at(-1) as Button];
  }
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
    const pokemon = context.combat?.style === 'pokemon';
    const expedition = context.combat?.style === 'exp33';
    const { skills, items } = actions(rules, run);
    const foe = rules.enemies[data.enemy_id] as Rules['enemies'][string];
    const phase = foe.phases?.[fight.phase];
    const { player, enemy, mana, limit, intent, log, outcome } = fight;
    const entries: Record<string, Button[]> = {
      skill: [], item: items.map(item => ({ label: item.name + ' x' + (run.inventory.consumables[item.name] ?? 1), input: item.name })),
      summon: Object.values(rules.summonDefinitions).map(s => ({
        label: s.name, input: s.id, disabled: !!fight.summon || !!fight.used[s.id],
      })),
    };
    for (const skill of skills) {
      const pp = fight.pp[skill.id] ?? skill.pp ?? 10;
      const amount = abilityCost(skill, context.combat?.style);
      const cost = pokemon ? pp + ' PP' : amount + (expedition ? ' AP' : ' MP');
      const heal = skill.healAmount ? ' +' + skill.healAmount + ' HP' : '';
      const item = skill.consumesItem && skill.requiresItem && skill.requiresItem !== skill.name ? ' (uses ' + skill.requiresItem + ')' : '';
      entries[skill.consumesItem ? 'item' : 'skill']?.push({
        label: skill.name + item + (skill.consumesItem && !skill.manaCost ? heal : ' ' + cost),
        input: skill.id, disabled: pokemon ? pp <= 0 : (expedition ? fight.ap : mana) < amount,
      });
    }
    const list = entries.skill as Button[];
    while (list.length < CHOICE_SLOT_COUNT - 1) list.push({ label: '??? Locked', input: '', disabled: true });
    const menu: Button[] = sceneOf(context.story, run.scene).choices.map(choice => {
      const input = choice.annotations.battle as string;
      const wait = input === 'defend' ? fight.guardCooldown : input === 'item' ? fight.itemCooldown : 0;
      return { input, label: choice.label + (wait ? ' (' + wait + ')' : ''), disabled: !!wait || entries[input]?.length === 0 || (expedition && input === 'attack' && fight.ap < 2) };
    });
    const charged = expedition ? fight.momentum >= 100 : limit >= rules.combat.limitChargeMax;
    menu.push({ input: 'limit', label: charged ? expedition ? 'Momentum Burst' : rules.playerConfig.limit_break.name : '', disabled: !charged },
      { input: 'summon', label: 'Summon', disabled: entries.summon?.every(b => b.disabled) });
    const title = fight.menu === 'skill' ? 'Select Skill' : fight.menu === 'item' ? 'Items' : intent ? intent.move.skill.name + ' in ' + intent.remaining : 'Round ' + fight.turn;
    const battle = {
      status: [
        'AC ' + (rules.playerConfig.ac + fight.buffs.ac), ...Object.keys(player.effects),
        ...(expedition ? ['AP ' + fight.ap, 'Combo ' + fight.combo, 'Momentum ' + fight.momentum] : []),
        ...Object.keys(enemy.effects).map(id => foe.name + ' ' + id),
      ].join('   '),
      charge: expedition ? fight.momentum / 100 : limit / rules.combat.limitChargeMax,
      playerStagger: player.stagger / (rules.playerConfig.stagger_threshold || 100),
      ally: fight.summon ? context.story.player?.allies?.[fight.summon.id] : undefined,
      allyName: fight.summon ? rules.summonDefinitions[fight.summon.id]?.name + ' ' + fight.summon.hp + ' HP' : undefined,
      turn: fight.turn, taunt: fight.taunt ?? '', rolls: fight.rolls ?? [null, null],
      hero: rules.playerConfig.name + '  ' + player.hp + '/' + player.max + ' HP' + (pokemon || expedition ? '' : '   ' + mana + ' MP'),
      foe: (phase?.name ?? foe.name) + '  ' + enemy.hp + '/' + enemy.max + ' HP',
      health: [player.hp / player.max, enemy.hp / enemy.max] as [number, number],
      mana: expedition ? fight.ap / 6 : pokemon ? 0 : mana / rules.playerConfig.mana, stagger: enemy.stagger / foe.stagger_threshold,
    };
    const buttons = controls(fight, menu, entries);
    if (outcome) {
      buttons.forEach(b => { b.disabled = true; });
      buttons[0] = { label: outcome === 'win' ? 'Victory!' : outcome === 'lose' ? 'Defeated' : 'Escaped!', input: 'finish' };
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
    if (input === 'more') return { slice: { ...fight, menuPage: fight.menuPage ? 0 : CHOICE_SLOT_COUNT - 2 } };
    if (['main', 'skill', 'item', 'summon'].includes(input)) return { slice: { ...fight, menu: input, menuPage: 0 } };
    return turn(fight, input, rulesOf(context), data, run, context.combat);
  },
});
