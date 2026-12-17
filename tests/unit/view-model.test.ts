import { describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/game/reducer.ts';
import { viewModel } from '../../src/view/view-model.ts';
import { moduleNotice, PLAY_AGAIN_LABEL, START_OVER_LABEL } from '../../src/view/strings.ts';
import { fakePage, testContext } from '../support/context.ts';
import { readToEnd } from '../support/explore.ts';
import { scene, storyOf } from '../support/game-fixture.ts';

const STORY = storyOf(
  {
    start: scene('id: start\nbg: room.png\nchars:\n  - cat.png', 'Hello there.\n\n### Choices\n\n- Hidden (requires: never) → start\n- Loud → loud\n- End (sets: never) → end\n- Last → last\n- Fight → fight'),
    loud: scene('id: loud\nmusic: tune.mp3\nhide_textbox: true\ncredits_text: Thanks', '### Choices\n\n- Back → start'),
    end: scene('id: end\nending_title: Fin', 'Over.'),
    last: scene('id: last\nno_restart: true', 'Gone.'),
    fight: scene('id: fight\nactions:\n  - type: start_battle\n    enemy_id: rat\n    win_target: end\n    lose_target: end', 'A rat.'),
  },
  { extra: { 'assets/bg/room.png': '', 'assets/char/cat.png': '', 'assets/music/tune.mp3': '', 'assets/music/base.mp3': '' }, config: { defaultMusic: 'base.mp3' }, choiceSlots: 6 },
);
const PAGE = fakePage(12);
const CONTEXT = testContext(STORY, { pagesOf: () => [PAGE] });
const at = (...choices: number[]) => {
  let state = readToEnd(newGame(CONTEXT, 1), CONTEXT);
  for (const index of choices) state = readToEnd(reduce(state, { type: 'choose', index }, CONTEXT), CONTEXT);
  return state;
};

describe('viewModel', () => {
  it('while text shows: the page, how much of it is revealed, and the scene presentation', () => {
    const state = reduce(newGame(CONTEXT, 1), { type: 'tick', dtMs: 35 }, CONTEXT);
    expect(viewModel(state, CONTEXT)).toEqual({
      background: 'assets/bg/room.png',
      sprites: [{ file: 'assets/char/cat.png', x: null, y: null, scale: 1 }],
      music: 'assets/music/base.mp3',
      page: PAGE,
      pageKey: 'start|0|0|Hello there.',
      revealCount: 3,
      revealing: true,
      awaitsAdvance: true,
      storyBoxVisible: true,
      choices: [],
      endingTitle: null,
      caption: null,
      notice: null,
      screen: null,
      canGoBack: false,
      settings: { speed: 'normal', auto: false, skip: false },
    });
  });

  it('a fully revealed page is no longer revealing', () => {
    const state = reduce(newGame(CONTEXT, 1), { type: 'advance' }, CONTEXT);
    expect(viewModel(state, CONTEXT)).toMatchObject({ revealCount: 12, revealing: false });
  });

  it('at choices: the offered choices with the action each one takes, under the last page read', () => {
    expect(viewModel(at(), CONTEXT)).toMatchObject({
      page: PAGE,
      pageKey: 'start|0|0|Hello there.',
      revealCount: 12,
      revealing: false,
      awaitsAdvance: false,
      storyBoxVisible: true,
      choices: [
        { label: 'Loud', action: { type: 'choose', index: 0 } },
        { label: 'End', action: { type: 'choose', index: 1 } },
        { label: 'Last', action: { type: 'choose', index: 2 } },
        { label: 'Fight', action: { type: 'choose', index: 3 } },
      ],
    });
  });

  it('scene music overrides the default; a hidden text box and a caption are passed on', () => {
    expect(viewModel(at(0), CONTEXT)).toMatchObject({ music: 'assets/music/tune.mp3', storyBoxVisible: false, caption: 'Thanks', background: null, canGoBack: true });
  });

  it('a visit without text shows no story box', () => {
    expect(viewModel(at(0), CONTEXT)).toMatchObject({ page: null, pageKey: '', storyBoxVisible: false, revealCount: 0 });
  });

  it('at an ending: its title and the play again button', () => {
    expect(viewModel(at(1), CONTEXT)).toMatchObject({ endingTitle: 'Fin', page: PAGE, awaitsAdvance: false, choices: [{ label: PLAY_AGAIN_LABEL, action: { type: 'playAgain' } }] });
  });

  it('at an ending that cannot be played again: neither title nor button', () => {
    expect(viewModel(at(2), CONTEXT)).toMatchObject({ endingTitle: null, choices: [] });
  });

  it('at a scene that waits for a module: the notice in place of the story box, and a way to start over', () => {
    expect(viewModel(at(3), CONTEXT)).toMatchObject({
      notice: moduleNotice('battle'),
      storyBoxVisible: false,
      page: null,
      choices: [{ label: START_OVER_LABEL, action: { type: 'restart', full: false } }],
    });
  });

  it('the page key changes with scene, block, page and text, and with nothing else', () => {
    const start = newGame(CONTEXT, 1);
    const key = (state: typeof start): string => viewModel(state, CONTEXT).pageKey;
    expect(key(reduce(start, { type: 'tick', dtMs: 50 }, CONTEXT))).toBe(key(start));
    expect(key(reduce(start, { type: 'set', settings: { auto: true } }, CONTEXT))).toBe(key(start));
    expect(key(at(1).run.phase === 'ending' ? reduce(at(), { type: 'choose', index: 1 }, CONTEXT) : start)).toBe('end|0|0|Over.');
  });
});
