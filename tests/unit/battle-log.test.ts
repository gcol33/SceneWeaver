import { expect, it } from 'vitest';
import { story } from '../../example/paths.ts';
import { blankRun } from '../../src/game/state.ts';
import { start, turn, type Rules } from '../../src/modules/battle/rules.ts';

it('separates the summon announcement and its attack with one period', () => {
  const ally = { id: 'bird', name: 'Bird', hp: 4, attack_bonus: 1, damage: 'd4', damageType: 'wind',
    duration: 2, canProtect: false, moves: [{ name: 'Peck' }] };
  const rules = { ...story.content as unknown as Rules, summonDefinitions: { bird: ally } };
  const data = { enemy_id: 'kite', terrain: 'none', enemy_hp_modifier: 1, win_target: 'win', lose_target: 'lose', flee_target: null };
  const result = turn(start(rules, data, null), ally.id, rules, data, blankRun(1, {}));
  expect(result.slice.log[0]).toContain('Bird joined. Peck ');
});
