import type { GameContext } from '../../game/context.ts';
import type { Encounter } from './schema.ts';
import { nextRandom } from '../../game/rng.ts';
import { applyEffect, hasFlag, hasItem } from '../../game/rules.ts';
import type { RunState } from '../../game/state.ts';

interface Status {
  type: string;
  chance?: number;
  duration?: number;
}

export interface Move {
  accuracy?: number;
  power?: number;
  pp?: number;
  critRatio?: number;
  category?: string;
  name: string;
  type?: string;
  damage?: string | number;
  hits?: number;
  isHeal?: boolean;
  healAmount?: number | string;
  isBuff?: boolean;
  statusEffect?: Status;
  critBonus?: number;
  attackBonus?: number;
  selfHeal?: number;
}

interface Skill extends Move {
  description?: string;
  id: string;
  manaCost: number;
  restoreMana?: number;
  requiresItem?: string;
  requiresFlag?: string;
  requiresSkill?: string;
  consumesItem?: boolean;
  clearsStatus?: boolean;
  appliesSelfStatus?: Status;
  appliesSelfBuff?: { type: string; attackBonus?: number; acBonus?: number; burnOnAttack?: number; immuneTo?: string[] };
}

interface Intent {
  id: string;
  skill: Move;
  chance: number;
  minTurn: number;
  prepTurns: number;
  cooldown: number;
  dialogue: string;
}

interface Stats {
  name: string;
  hp: number;
  ac: number;
  attack_bonus: number;
  damage: string;
  type: string;
  stagger_threshold: number;
  weakpoint?: string;
  attack?: number;
  defense?: number;
  spAttack?: number;
  spDefense?: number;
  speed?: number;
  passives?: string[];
}

interface Phase {
  name: string;
  hp_threshold: number;
  attack_bonus?: number;
  intents_only?: boolean;
  sprite: string;
  music?: string;
  dialogue?: string;
}

interface Enemy extends Stats {
  dialogue: Record<string, string[]>;
  moves: Move[];
  ai: string;
  intentGlobalCooldown?: number;
  intents?: Intent[];
  phases?: Phase[];
  super_moves?: Move[];
}

interface Summon extends Pick<Stats, 'name' | 'hp' | 'attack_bonus' | 'damage'> {
  id: string;
  damageType: string;
  moves: Move[];
  duration: number;
  canProtect: boolean;
}

interface Effect {
  duration: number;
  damagePerTurn?: number;
  damageOnAction?: number;
  stacks?: boolean;
  skipsTurn?: boolean;
  acBonus?: number;
  attackBonus?: number;
  damageBonus?: number;
  selfDamageChance?: number;
  selfDamagePercent?: number;
  burnMultiplier?: number;
  manaPerTurn?: number;
  healPerTurn?: number;
}

interface Item {
  name: string;
  heals?: number;
  restoresMana?: number;
  restoresFullMana?: boolean;
  curesStatus?: string;
  appliesStatus?: string | Status;
}

interface Terrain {
  healPerTurn?: number;
  typeBonus?: Record<string, number>;
  statusChanceBonus?: Record<string, number>;
  accuracyPenalty?: number;
}

type Passive = 'attackBonus' | 'acBonus' | 'lifesteal' | 'damageReduction' | 'healPerTurn' | 'manaPerTurn';

export interface Rules {
  combat: {
    defendCooldown: number;
    defendStaggerReduction: number;
    critMultiplier: number;
    minDamage: number;
    fleeThreshold: number;
    limitChargeMax: number;
    limitChargeOnHit: number;
    limitChargeOnTakeDamage: number;
  };
  ai: { aggroHealThreshold: number; healThreshold: number };
  terrainTypes: Record<string, Terrain>;
  passiveTypes: Record<string, Partial<Record<Passive, number>>>;
  playerConfig: Stats & { mana: number; skills: Skill[]; limit_break: Move };
  enemies: Record<string, Enemy>;
  summonDefinitions: Record<string, Summon>;
  typeChart: Record<string, Record<string, number>>;
  statusEffects: Record<string, Effect>;
  battleItems: Record<string, Item>;
}

export type { Encounter } from './schema.ts';

type Conditions = Record<string, { turns: number; stacks: number }>;

interface Fighter {
  hp: number;
  max: number;
  stagger: number;
  effects: Conditions;
}

export interface Fight {
  player: Fighter;
  enemy: Fighter;
  mana: number;
  limit: number;
  pp: Record<string, number>;
  ap: number;
  combo: number;
  momentum: number;
  turn: number;
  phase: number;
  intent: { move: Intent; remaining: number } | null;
  used: Record<string, number>;
  guardCooldown: number;
  itemCooldown: number;
  menu: string;
  menuPage?: number;
  log: [string, string];
  rolls: [number | null, number | null];
  taunt: string;
  buffs: { attack: number; ac: number; fire: number; immune: string[] };
  summon: { id: string; hp: number; turns: number } | null;
  outcome: 'win' | 'lose' | 'flee' | null;
}

/** Dialogue selection leaves the combat random stream untouched. */
function speech(foe: Enemy, trigger: string, turn: number): string {
  const lines = foe.dialogue[trigger] ?? foe.dialogue.attack_default;
  return lines?.[turn % lines.length] ?? '';
}

function fighter(max: number, hp = max): Fighter {
  return { max, hp, stagger: 0, effects: {} };
}

export function start(rules: Rules, data: Encounter, previous: Fight | null): Fight {
  const enemy = rules.enemies[data.enemy_id];
  if (!enemy) throw new Error('Unknown enemy ' + data.enemy_id);
  const player = rules.playerConfig;
  return {
    pp: {}, ap: 6, combo: 0, momentum: 0,
    player: fighter(player.hp, previous?.player.hp || player.hp),
    enemy: fighter(Math.max(1, Math.floor(enemy.hp * data.enemy_hp_modifier))),
    mana: previous?.mana ?? player.mana, limit: previous?.limit ?? 0, turn: 1, phase: 0,
    guardCooldown: 0, itemCooldown: 0, used: {}, intent: null, menu: 'main', outcome: null, summon: null,
    buffs: { attack: 0, ac: 0, fire: 0, immune: [] },
    rolls: [null, null], taunt: speech(enemy, 'battle_start', 0),
    log: [player.name + ' faces ' + enemy.name + '.', 'Choose an action.'],
  };
}

function dice(value: string | number, face: (sides: number) => number) {
  if (typeof value === 'number') return value;
  const parts = /^(\d*)d(\d+)([+-]\d+)?$/.exec(value);
  if (!parts) throw new Error('Invalid dice ' + value);
  let sum = Number(parts[3] ?? 0);
  for (let i = 0; i < Number(parts[1] || 1); i++) sum += face(Number(parts[2]));
  return sum;
}

export function attackResult(roll: number, bonus: number, ac: number, critBonus = 0) {
  const critical = roll !== 1 && (roll + bonus >= 20 || roll >= 20 - critBonus);
  return { critical, hit: roll !== 1 && (critical || roll + bonus >= ac) };
}

export function applyStatus(rules: Rules, who: Fighter, status: Status) {
  const effect = rules.statusEffects[status.type] as Effect;
  const previous = who.effects[status.type];
  const stacks = effect.stacks ? 1 + (previous?.stacks ?? 0) : 1;
  const duration = status.duration ?? effect.duration;
  const turns = effect.stacks ? Math.max(previous?.turns ?? 0, duration) : duration;
  who.effects[status.type] = { stacks, turns };
}

export function abilityCost(skill: Skill, style?: string) {
  return style === 'exp33' && !skill.consumesItem ? skill.manaCost || 3 : skill.manaCost;
}

export function actions(rules: Rules, run: RunState) {
  const skills = rules.playerConfig.skills.filter(skill =>
    (!skill.requiresItem || hasItem(run.inventory, skill.requiresItem)) &&
    (!skill.requiresFlag || hasFlag(run, skill.requiresFlag)) &&
    (!skill.requiresSkill || run.inventory.skills.includes(skill.requiresSkill)));
  const items = Object.values(rules.battleItems).filter(item => hasItem(run.inventory, item.name) &&
    !skills.some(skill => skill.requiresItem === item.name));
  return { skills, items };
}

function heal(who: Fighter, amount: number) {
  who.hp = Math.min(who.max, who.hp + amount);
}

export function restore(fight: Fight, rules: Rules, amount: number | null): Fight {
  const next = structuredClone(fight);
  heal(next.player, amount ?? next.player.max);
  if (amount === null) next.mana = rules.playerConfig.mana;
  return next;
}

function chooseMove(enemy: Enemy, fight: Fight, random: () => number, ai: Rules['ai']): Move {
  const moves = fight.phase && enemy.super_moves ? [...enemy.moves, ...enemy.super_moves] : enemy.moves;
  const aggressive = enemy.ai === 'aggressive';
  const low = fight.enemy.hp / fight.enemy.max < (aggressive ? ai.aggroHealThreshold : enemy.ai === 'defensive' ? 0.5 : ai.healThreshold);
  const healing = moves.find(m => m.isHeal);
  if (low && healing) return healing;
  if (aggressive) {
    const average = (move: Move) => dice(move.damage ?? 0, sides => (sides + 1) / 2);
    return moves.reduce((a, b) => average(a) >= average(b) ? a : b);
  }
  return moves[Math.floor(random() * moves.length)] as Move;
}

/** One action and its response are a single deterministic state transition. */
export function turn(current: Fight, input: string, rules: Rules, data: Encounter, run: RunState, settings?: GameContext['combat']) {
  const pokemon = settings?.style === 'pokemon';
  const expedition = settings?.style === 'exp33';
  const grade = settings?.grade ?? 0;
  const bonusFactor = grade === 2 ? 1.25 : grade === -1 ? 0.75 : 1;
  const fight = structuredClone(current);
  const { player, enemy, buffs } = fight;
  const { playerConfig: hero, combat } = rules;
  const terrain = rules.terrainTypes[settings?.terrain ?? data.terrain];
  if (!terrain) throw new Error('Unknown terrain ' + data.terrain);
  const boss = rules.enemies[data.enemy_id] as Enemy;
  const passive = (who: Fighter, key: Passive) => (who === player ? hero : boss).passives
    ?.reduce((sum, id) => sum + (rules.passiveTypes[id]?.[key] ?? 0), 0) ?? 0;
  let rngSeed = run.rngSeed;
  let inventory = run.inventory;
  const random = () => {
    const roll = nextRandom(rngSeed);
    rngSeed = roll.seed;
    return roll.value;
  };
  const roll = (value: string | number) => dice(value, sides => Math.floor(random() * sides) + 1);
  const d20 = () => settings?.roll ?? roll('d20');
  const gain = (amount: number) => { fight.mana = Math.min(hero.mana, fight.mana + amount); };
  let defending = false;
  fight.rolls = [null, null];
  let reaction = '';
  let acted = false;
  const hit = (who: Fighter, amount: number, charge = true) => {
    if (charge && amount > 0) amount = Math.max(combat.minDamage, amount - passive(who, 'damageReduction'));
    const ally = fight.summon;
    if (who === player && ally && amount >= who.hp && rules.summonDefinitions[ally.id]?.canProtect) {
      ally.hp -= amount;
      if (ally.hp <= 0) fight.summon = null;
      return rules.summonDefinitions[ally.id]?.name + ' intercepted ' + amount;
    }
    who.hp = Math.max(0, who.hp - amount);
    if (charge && amount > 0) {
      fight.limit = Math.min(combat.limitChargeMax, fight.limit +
        (who === player ? combat.limitChargeOnTakeDamage : combat.limitChargeOnHit));
      const source = who === player ? enemy : player;
      heal(source, Math.floor(amount * passive(source, 'lifesteal')));
    }
    return amount + ' damage';
  };
  const status = (who: Fighter, effect: Status) => {
    if (who === player && buffs.immune.includes(effect.type)) return '';
    const adjustment = who === enemy ? grade * 0.1 : 0;
    if (!settings?.status && random() >= (effect.chance ?? 1) + adjustment + (terrain.statusChanceBonus?.[effect.type] ?? 0)) return '';
    applyStatus(rules, who, effect);
    return ' + ' + effect.type;
  };
  const modifier = (who: Fighter, key: 'attackBonus' | 'acBonus' | 'damageBonus') =>
    Object.keys(who.effects).reduce((sum, type) => sum + (rules.statusEffects[type]?.[key] ?? 0), 0);
  const strike = (attacker: Pick<Stats, 'type' | 'damage' | 'attack_bonus' | 'spAttack' | 'attack'>, move: Move, target: Fighter, automatic = false) => {
    const outgoing = target === enemy;
    const source = outgoing ? player : enemy;
    const defense = outgoing ? boss : hero;
    const ac = defense.ac + passive(target, 'acBonus') + modifier(target, 'acBonus') + (outgoing ? 0 : buffs.ac);
    const bonus = attacker.attack_bonus + modifier(source, 'attackBonus') + (outgoing ? buffs.attack : 0)
      + passive(source, 'attackBonus') + (move.attackBonus ?? 0) - (terrain.accuracyPenalty ?? 0);
    let die = automatic ? 0 : d20();
    if (outgoing && !automatic && grade && attacker === hero) die = grade > 0 ? Math.max(die, d20()) : Math.min(die, d20());
    const type = move.type ?? attacker.type;
    const { critical, hit: lands } = pokemon
      ? { hit: random() * 100 < (move.accuracy ?? 100), critical: random() < (move.critRatio ?? 1) / 16 }
      : expedition ? { hit: true, critical: defense.weakpoint === type }
      : attackResult(die, bonus, ac, move.critBonus);
    if (!automatic && (!outgoing || attacker === hero)) {
      fight.rolls[outgoing ? 0 : 1] = die;
      if (outgoing) reaction = critical ? 'got_crit' : lands ? 'got_hit' : 'player_missed';
    }
    const label = move.name + (automatic ? '' : ' [' + die + '+' + bonus + ']');
    if (!automatic && !lands) return label + ' missed' + (die === 1 ? status(source, { type: 'confusion', duration: 1 }) : '');
    const multiplier = (rules.typeChart[type]?.[defense.type] ?? 1) * (terrain.typeBonus?.[type] ?? 1);
    const damage: number[] = [];
    for (let i = 0; i < (move.hits ?? 1); i++) {
      const guard = !outgoing && defending && grade >= 0 ? 0.5 : 1;
      const quality = outgoing ? bonusFactor : guard;
      if (pokemon) {
        const special = move.category === 'special';
        const atk = (special ? attacker.spAttack : attacker.attack) ?? 10;
        const def = (special ? defense.spDefense : defense.defense) ?? 10;
        const power = Math.floor((move.power ?? 40) * atk / def / 2) + 2;
        let points = Math.floor(power * (85 + Math.floor(random() * 16)) / 100);
        points = Math.floor(points * (rules.typeChart[type]?.[defense.type] ?? 1));
        if (type === attacker.type) points = Math.floor(points * 1.5);
        if (critical) points = Math.floor(points * 1.5);
        damage.push(Math.max(1, Math.floor(points * quality * (terrain.typeBonus?.[type] ?? 1))));
      } else {
        const base = settings?.damage ?? (roll(move.damage ?? attacker.damage) + modifier(source, 'damageBonus'));
        let points = expedition ? Math.floor(base * (1 + fight.combo / 10)) : base;
        if (critical) points = Math.floor(points * (expedition ? 1.5 : combat.critMultiplier));
        damage.push(multiplier ? Math.max(combat.minDamage, Math.floor(points * quality * multiplier)) : 0);
      }
    }
    if (!outgoing && defending) {
      if (grade === 2) return 'PARRY! ' + hit(enemy, roll('1d5'));
      if (grade === 1) return 'DODGE!';
      if (grade < 0) status(player, { type: 'confusion', duration: 1 });
    }
    if (expedition && input !== 'limit') {
      fight.combo = Math.min(10, fight.combo + 1);
      fight.momentum = Math.min(100, fight.momentum + 10 + Math.max(0, grade) * 5);
    }
    if (!outgoing) player.stagger = Math.min(hero.stagger_threshold ?? 100, player.stagger + (defending ? 0 : 10));
    const total = damage.reduce((a, b) => a + b);
    const result = hit(target, total, input !== 'limit');
    if (pokemon && outgoing && input === 'attack' && attacker === hero) hit(player, Math.floor(total * 0.25), false);
    let extra = move.statusEffect ? status(target, move.statusEffect) : '';
    if (outgoing && buffs.fire > 0) {
      buffs.fire--;
      extra += status(target, { type: 'burn' });
    }
    if (outgoing && !automatic) {
      enemy.stagger += (input === 'attack' ? 10 : 15) + (critical ? 10 : 0);
      if (enemy.stagger >= boss.stagger_threshold) {
        enemy.stagger = 0;
        extra += status(enemy, { type: 'stun' });
      }
    }
    return label + (critical ? ' critical' : '') + ' ' + result + extra;
  };
  const appendMessage = (line: string, message: string) => {
    if (!line) return message;
    return line + ('.!?'.includes(line.slice(-1)) ? ' ' : '. ') + message;
  };
  const act = (who: Fighter, action: () => string) => {
    const messages: string[] = [];
    heal(who, (terrain.healPerTurn ?? 0) + passive(who, 'healPerTurn'));
    if (who === player) gain(passive(who, 'manaPerTurn'));
    let blocked = false;
    const effects = Object.entries(who.effects);
    const burnMultiplier = Object.keys(who.effects).reduce((scale, id) =>
      scale * (rules.statusEffects[id]?.burnMultiplier ?? 1), 1);
    for (const [type, condition] of effects) {
      const effect = rules.statusEffects[type] as Effect;
      const damage = (effect.damagePerTurn ?? 0) * condition.stacks * (type === 'burn' ? burnMultiplier : 1);
      if (damage) messages.push(type + ' ' + hit(who, damage, false));
      if (effect.manaPerTurn && who === player) gain(effect.manaPerTurn);
      if (effect.healPerTurn) heal(who, effect.healPerTurn);
      if (effect.skipsTurn) { blocked = true; messages.push(type); }
      if (effect.selfDamageChance && random() < effect.selfDamageChance) {
        blocked = true;
        messages.push('confusion ' + hit(who, Math.ceil(who.max * Number(effect.selfDamagePercent)), false));
      }
    }
    if (!blocked && who.hp > 0) {
      const bleed = who.effects.bleed && rules.statusEffects.bleed?.damageOnAction;
      if (bleed) messages.push('bleed ' + hit(who, bleed, false));
      if (who.hp > 0) messages.push(action());
    }
    for (const [type, condition] of effects) if (--condition.turns === 0 && who.effects[type] === condition) Reflect.deleteProperty(who.effects, type);
    return messages.reduce(appendMessage, '');
  };
  const consume = (item: string) => {
    fight.itemCooldown = 6;
    inventory = applyEffect(run, { kind: 'removeItem', item }).inventory;
  };
  const playerAction = () => {
    acted = true;
    if (expedition && input === 'attack') fight.ap -= 2;
    if (input === 'attack') return pokemon
      ? strike(hero, { name: 'Struggle', power: 50, type: 'physical' }, enemy) + '. Recoil damage!'
      : strike(hero, { name: 'Attack' }, enemy);
    if (input === 'limit') {
      fight.limit = 0;
      const finisher = expedition ? { ...hero.limit_break, hits: hero.limit_break.hits ?? 3 }
        : pokemon ? { ...hero.limit_break, power: 200 } : hero.limit_break;
      const message = strike(hero, finisher, enemy, true);
      if (expedition) { fight.momentum = 0; fight.combo = 0; }
      heal(player, hero.limit_break.selfHeal ?? 0);
      return message;
    }
    if (input === 'defend') {
      defending = true;
      if (pokemon) {
        applyStatus(rules, player, { type: 'defense_up' });
        heal(player, Math.floor(player.max / 10));
      }
      if (expedition) fight.ap = Math.min(6, fight.ap + 1);
      fight.guardCooldown = combat.defendCooldown + 1;
      player.stagger = Math.max(0, player.stagger - combat.defendStaggerReduction);
      return grade > 0 ? 'Defending.' : grade < 0 ? 'Fumble!' : 'Defending. Half damage this round.';
    }
    if (input === 'flee') {
      const escaped = pokemon ? (hero.speed ?? 10) >= (boss.speed ?? 10) || random() < 0.5
        : expedition ? random() < 0.3 + fight.momentum / 200 : d20() >= combat.fleeThreshold;
      if (!escaped) return 'Escape failed.';
      fight.outcome = 'flee';
      return 'Escaped.';
    }
    const ally = rules.summonDefinitions[input];
    if (ally) {
      fight.summon = { id: ally.id, hp: ally.hp, turns: ally.duration };
      fight.used[input] = fight.turn;
      return ally.name + ' joined.';
    }
    const { skills, items } = actions(rules, run);
    const item = items.find(it => it.name === input);
    if (item) {
      reaction = 'player_healed';
      consume(item.name);
      heal(player, item.heals ?? 0);
      gain(item.restoresFullMana ? hero.mana : item.restoresMana ?? 0);
      if (item.curesStatus) Reflect.deleteProperty(player.effects, item.curesStatus);
      if (item.appliesStatus) status(player, typeof item.appliesStatus === 'string' ? { type: item.appliesStatus } : item.appliesStatus);
      return item.name;
    }
    const skill = skills.find(s => s.id === input);
    if (!skill) throw new Error('Unavailable skill ' + input);
    if (pokemon) fight.pp[input] = (fight.pp[input] ?? skill.pp ?? 10) - 1;
    else if (expedition) fight.ap -= abilityCost(skill, settings?.style);
    else {
      if (skill.manaCost > fight.mana) throw new Error('Unavailable skill ' + input);
      fight.mana -= skill.manaCost;
    }
    if (skill.restoreMana) { gain(skill.restoreMana); return skill.name + ' +' + skill.restoreMana + ' MP'; }
    if (skill.requiresItem && skill.consumesItem) consume(skill.requiresItem);
    if (skill.isBuff && skill.statusEffect) return skill.name + status(player, skill.statusEffect);
    if (!skill.isHeal) return strike(hero, skill, enemy);
    reaction = 'player_healed';
    const amount = Math.floor(roll(skill.healAmount ?? 0) * bonusFactor);
    heal(player, amount);
    if (skill.clearsStatus) player.effects = {};
    if (skill.appliesSelfStatus) status(player, skill.appliesSelfStatus);
    const buff = skill.appliesSelfBuff;
    if (buff) {
      buffs.ac += buff.acBonus ?? 0;
      buffs.attack += buff.attackBonus ?? 0;
      buffs.fire += buff.burnOnAttack ?? 0;
      buffs.immune.push(...buff.immuneTo ?? []);
    }
    return skill.name + ' +' + amount + ' HP';
  };

  const enemyAction = () => {
    if (fight.intent) {
      if (--fight.intent.remaining > 0) return fight.intent.move.dialogue;
      const intent = fight.intent.move;
      fight.intent = null;
      fight.used[intent.id] = fight.turn;
      fight.used.any = fight.turn;
      return strike(boss, intent.skill, player, true);
    }
    const phase = boss.phases?.[fight.phase];
    const elapsed = (key: string) => fight.turn - (fight.used[key] ?? -Infinity);
    if (elapsed('any') >= (boss.intentGlobalCooldown ?? 3)) {
      for (const intent of boss.intents ?? []) {
        if (intent.minTurn > fight.turn || elapsed(intent.id) < intent.cooldown) continue;
        if (phase?.intents_only || random() < intent.chance) {
          fight.intent = { move: intent, remaining: intent.prepTurns };
          return intent.dialogue;
        }
      }
    }
    if (phase?.intents_only) return phase.name + ' is recovering.';
    const move = chooseMove(boss, fight, random, rules.ai);
    if (move.isHeal) {
      const amount = roll(move.healAmount ?? 0);
      heal(enemy, amount);
      return move.name + ' +' + amount + ' HP';
    }
    return strike({ ...boss, attack_bonus: phase?.attack_bonus ?? boss.attack_bonus }, move, player);
  };

  fight.menu = 'main';
  fight.log = [act(player, playerAction), ''];
  const ally = fight.summon;
  if (ally && enemy.hp && player.hp) {
    const definition = rules.summonDefinitions[ally.id] as Summon;
    const move = definition.moves[Math.floor(random() * definition.moves.length)] as Move;
    fight.log[0] = appendMessage(fight.log[0], strike({ ...definition, type: definition.damageType }, move, enemy));
  }
  boss.phases?.forEach((phase, i) => {
    if (enemy.hp <= phase.hp_threshold * enemy.max) fight.phase = Math.max(i, fight.phase);
  });
  const trigger = !acted ? 'player_stunned' : player.hp <= player.max / 4 ? 'player_low_hp'
    : defending ? 'player_defended' : reaction || (enemy.hp <= enemy.max * 0.3 ? 'self_low_hp'
      : Object.keys(enemy.effects).length ? 'has_status' : 'default');
  fight.taunt = (current.phase !== fight.phase && boss.phases?.[fight.phase]?.dialogue)
    || speech(boss, 'attack_' + trigger, fight.turn - 1);
  if (player.hp && enemy.hp && !fight.outcome) fight.log[1] = act(enemy, enemyAction);
  if (ally && --ally.turns === 0) fight.summon = null;
  if (!player.hp || !enemy.hp) fight.outcome = player.hp ? 'win' : 'lose';
  if (fight.outcome) fight.taunt = speech(boss, fight.outcome === 'win' ? 'defeat' : 'victory', fight.turn);
  fight.guardCooldown = Math.max(0, fight.guardCooldown - 1);
  fight.itemCooldown = Math.max(0, fight.itemCooldown - 1);
  if (expedition) {
    fight.ap = Math.min(6, fight.ap + 3);
    if (input === 'defend' || fight.log[0].includes('missed')) {
      fight.combo = 0;
      fight.momentum = Math.max(0, fight.momentum - 5);
    }
  }
  fight.turn++;
  return { slice: fight, run: { rngSeed, inventory } };
}
