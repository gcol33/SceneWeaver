import { expect, it } from 'vitest';
import { MODULE_RUNTIMES } from '../../src/modules/runtimes.ts';
import { paths, story } from '../../example/paths.ts';

it('plays every example scene with the registered modules', () => {
  const visited = new Set(paths.flatMap(path => path.scenes));
  expect(visited).toEqual(new Set(Object.keys(story.scenes)));
  const modules = Object.values(story.scenes).flatMap(scene => scene.actions.map(action => action.module));
  expect(new Set(modules)).toEqual(new Set(MODULE_RUNTIMES.map(runtime => runtime.id)));
});
