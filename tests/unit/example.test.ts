import { expect, it } from 'vitest';
import { paths, story } from '../../example/paths.ts';

it('plays every example scene with the registered modules', () => {
  expect(new Set(paths.flatMap(path => path.scenes))).toEqual(new Set(Object.keys(story.scenes)));
});
