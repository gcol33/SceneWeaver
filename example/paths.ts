import { example } from './game.ts';
import { buildGame } from '../src/compiler/node.ts';
import { replayRoutes } from '../tests/support/routes.ts';

const build = buildGame(example, [], 'public');
if (!build.story || build.diagnostics.length) throw new Error(JSON.stringify(build.diagnostics));
export const story = build.story;
export const paths = replayRoutes([
  ['late', 1, '1'],
  ['delivered', 1, '000000000'],
  ['late', 1, '0000000000001'],
])(story);
