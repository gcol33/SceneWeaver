import type { Game } from '../src/compiler/node.ts';
import type { Rules } from '../src/modules/battle/rules.ts';

const stats = { hp: 12, ac: 2, attack_bonus: 4, damage: 'd4', type: 'wind', stagger_threshold: 100 };
const rules: Rules = {
  playerConfig: { ...stats, name: 'Pip', mana: 4, skills: [{ id: 'gust', name: 'Gust', requiresSkill: 'Gust', damage: 5, manaCost: 1 }],
    limit_break: { name: 'Gale', damage: 10 } },
  enemies: { kite: { ...stats, hp: 2, name: 'Kite', ai: 'random',
    dialogue: { battle_start: ['Catch me!'] }, moves: [{ name: 'Dive', damage: 1 }] } },
  combat: { defendCooldown: 2, defendStaggerReduction: 10, critMultiplier: 2, minDamage: 2, fleeThreshold: 10,
    limitChargeMax: 10, limitChargeOnHit: 5, limitChargeOnTakeDamage: 5 },
  ai: { aggroHealThreshold: 0.2, healThreshold: 0.4 }, terrainTypes: { none: {} },
  passiveTypes: {}, summonDefinitions: {}, typeChart: {}, statusEffects: { confusion: { duration: 1 } }, battleItems: {},
};
const tarotCards = ['Moon', 'Star', 'Sun'].map(name => ({
  name, image: 'art/' + name + '.svg', hasItem: name, flavor: 'A light in the sky.', hint: 'Follow the kite.',
}));

export const example: Game = {
  root: import.meta.dirname,
  config: { title: 'The Wind Post', start: 'pier', restart: 'recap', defaultMusic: null, defaultEndingTitle: 'Home',
    scenesDir: 'scenes', assetDirs: { background: 'art', sprite: 'art', music: 'audio', sfx: 'audio' } },
  content: () => ({
    assets: ['art/back.svg', ...tarotCards.map(card => card.image)], texts: [],
    values: { ...rules, tarotCards, reader: 'Sky', cardBack: 'art/back.svg',
      MEMORY_DATA: { Moon: { text: ['A silver stamp.', 'A letter delivered.'] } } },
  }),
};
