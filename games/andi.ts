import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Game } from '../src/compiler/node.ts';

import { andiContent } from './andi-content.ts';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * "Andi: Escape from Rennweg", the acceptance game. Its scenes and assets are
 * read in place from its own checkout, by default next to this repository;
 * `SW_ANDI_ROOT` points elsewhere.
 */
export const andiGame: Game = {
  root: resolve(process.env.SW_ANDI_ROOT ?? resolve(here, '..', '..', 'andi-escape-from-rennweg')),
  content: andiContent,
  adapt(story) {
    // At the third encounter both colleagues must be possible on a d2.
    const roll = story.scenes.jk_r5_roll;
    if (!roll) throw new Error('Missing fourth-floor encounter');
    const actions = roll.actions.map(action => action.type === 'roll_dice'
      ? { ...action, data: { ...action.data, threshold: 1 } } : action);
    return { ...story, scenes: { ...story.scenes, jk_r5_roll: { ...roll, actions } } };
  },
  config: {
    title: 'Andi: Escape from Rennweg',
    scenesDir: 'scenes',
    assetDirs: {
      background: 'assets/bg',
      sprite: 'assets/char',
      music: 'assets/music',
      sfx: 'assets/sfx',
    },
    start: 'start',
    restart: 'memory_start',
    defaultMusic: 'default.mp3',
    defaultEndingTitle: 'The adventure is complete!',
  },
};
