import { describe, expect, it } from 'vitest';
import { andiGame } from '../../games/andi.ts';
import { buildGame } from '../../src/compiler/node.ts';
import { enterScene } from '../../src/game/flow.ts';
import { newGame } from '../../src/game/reducer.ts';
import { validateState } from '../../src/game/validate.ts';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import { MODULE_SCHEMAS } from '../../src/modules/schemas.ts';
import type { Story } from '../../src/story/types.ts';
import { THEMES } from '../../src/theme/themes.ts';
import { testContext } from '../support/context.ts';
import { explore, readToEnd } from '../support/explore.ts';
import { andiSceneClasses, SCENES_WAITING_FOR_MODULES } from '../support/andi.ts';
import { standIn } from '../support/stand-ins.ts';

const build = buildGame(andiGame, THEMES, 'public');
const story = build.story as Story;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('the Andi game', () => {
  it('compiles: 139 scenes, no errors, no character outside the theme fonts', () => {
    expect(build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(build.story).not.toBeNull();
    expect(Object.keys(story.scenes)).toHaveLength(139);
    expect(build.assets).toHaveLength(70);
  });

  it('has exactly the known warnings', () => {
    const warnings = build.diagnostics.filter((diagnostic) => diagnostic.severity === 'warning').map((diagnostic) => `${diagnostic.code} ${diagnostic.file.replace('scenes/', '')}`);
    expect(warnings.sort()).toEqual(
      [
        'id-mismatch agnes_battle.md',
        'flag-never-read cat_scene_1.md',
        'flag-never-read cat_scene_2.md',
        'flag-never-read cat_scene_3.md',
        'flag-never-read cat_scene_4.md',
        'flag-never-read cat_scene_5.md',
        'flag-never-read dnd_group_victory.md',
        'flag-never-read FRANZ_1.md',
        'flag-never-read johannes_battle.md',
        'flag-never-read quiz_excursion_win.md',
        'flag-never-set jk_return.md',
        'flag-never-set jk_return.md',
        'unreachable-scene dnd_group_battle_coffee.md',
        'ending-field-ignored victory_screen.md',
        'ending-field-ignored win_screen.md',
        'ending-field-ignored win_screen.md',
      ].sort(),
    );
  });

  it('the scenes that wait for a module are exactly the listed ones', () => {
    const have = new Set(MODULE_RUNTIMES.map((module) => module.id));
    const waiting: Record<string, string[]> = {};
    for (const scene of Object.values(story.scenes)) {
      for (const action of scene.actions) {
        if (have.has(action.module)) continue;
        const list = (waiting[action.module] ??= []);
        if (!list.includes(scene.id)) list.push(scene.id);
      }
    }
    for (const list of Object.values(waiting)) list.sort();
    expect(waiting).toEqual(SCENES_WAITING_FOR_MODULES);
    expect(Object.values(waiting).flat()).toHaveLength(20);
  });

  it('every scene can be entered and read to its end: choices, an ending, a module notice, or another scene', () => {
    const context = testContext(story);
    const base = newGame(context, 1);
    const outcomes: Record<string, number> = {};
    const classes = andiSceneClasses(story);
    for (const id of Object.keys(story.scenes)) {
      const state = readToEnd(enterScene(base, id, context), context);
      expect(validateState(state, story), id).toEqual([]);
      const outcome = state.run.scene !== id ? 'routed on' : state.run.phase;
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      if (state.run.scene !== id) continue;
      expect(state.run.phase === 'module', id).toBe(classes.waiting.has(id));
      if (state.run.phase === 'choices') expect(state.run.presented ?? story.scenes[id]?.choices, id).not.toHaveLength(0);
    }
    expect(Object.values(outcomes).reduce((sum, count) => sum + count, 0)).toBe(139);
  });

  it('with only the core module, play from the start reaches these endings and module notices and never a dead end', () => {
    const { paths, reached } = explore(testContext(story), SEEDS, { detail: 'full', playAgain: true });
    const stops = paths.map((path) => `${path.stop.kind} ${path.stop.scene}${path.stop.module === null ? '' : ` (${path.stop.module})`}`).sort();
    expect(stops).toEqual(
      [
        'ending GIS_ending',
        'ending coffee_end_bad',
        'ending ending_early_exit',
        'ending squirrel_police_ending',
        'module AGNES_battle (battle)',
        'module AGNES_battle_coffee (battle)',
        'module ANNA_battle (battle)',
        'module ANNA_battle_coffee (battle)',
        'module FRANZ_before_elevator0 (tarot)',
        'module memory_start (memory)',
        'module quiz_excursion (quiz)',
      ].sort(),
    );
    expect(reached.size).toBe(40);
  });

  it('with stand-ins for the missing modules, one run from the start reaches 104 scenes and every stop is an ending', () => {
    const have = new Set(MODULE_RUNTIMES.map((module) => module.id));
    const modules = [...MODULE_RUNTIMES, ...MODULE_SCHEMAS.filter((schema) => !have.has(schema.id)).map(standIn)];
    const { paths, reached } = explore(testContext(story, { modules }), SEEDS, { detail: 'full', playAgain: false });
    expect(paths.map((path) => path.stop.kind)).toEqual(paths.map(() => 'ending'));
    expect(paths).toHaveLength(15);
    expect(reached.size).toBe(104);
  });
});
