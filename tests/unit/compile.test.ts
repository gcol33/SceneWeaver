import { describe, expect, it } from 'vitest';
import { maxSimultaneousChoices } from '../../src/compiler/compile.ts';
import { f } from '../../src/compiler/fields.ts';
import type { ModuleSchema } from '../../src/compiler/module-schema.ts';
import { coreSchema } from '../../src/modules/core/schema.ts';
import { codes, compileScenes, find, scene, storyOf } from '../support/game-fixture.ts';

const END = scene('id: end', 'The end.');

describe('compileStory: a valid game', () => {
  const assets = { 'assets/bg/room.png': '', 'assets/char/cat.png': '', 'assets/music/tune.mp3': '', 'assets/sfx/click.mp3': '' };
  const story = storyOf(
    {
      start: scene(
        ['id: start', 'bg: room.png', 'music: tune.mp3', 'chars:', '  - cat.png', '  - file: cat.png', '    x: 10', '    y: 20', '    scale: 1.5', 'set_flags:', '  - met', 'set_key_flags:', '  - seen_intro', 'add_items:', '  - Lamp', '  - name: Coin', '    type: consumable', '    count: 3'].join('\n'),
        ['Hello.', '', '---', '', 'Second block.', '', '### Choices', '', '- Take it (requires: met, !gone) (uses: Coin) (sets: took) (sfx: click.mp3) → middle', '- Leave (require_items: Lamp) (require_skills: !Fly) -> end'].join('\n'),
      ),
      middle: scene(
        ['id: middle', 'clear_flags:', '  - met', 'use_items:', '  - Lamp', 'actions:', '  - type: grant_skill', '    skill: Fly', '  - type: goto', '    target: end', '    requires: took, gone', '  - type: goto', '    target: start'].join('\n'),
        'Middle.',
      ),
      end: scene(['id: end', 'ending_title: "ENDING: Done"', 'death_flag: fell', 'set_flags:', '  - gone'].join('\n'), 'The end.'),
      wake: scene(['id: wake', 'random_texts:', '  - "One. ||| Two."', '  - Three.', 'random_flavor:', '  - Plain.', '  - text: You fell.', '    requires: fell', 'no_read_tracking: true', 'hide_textbox: true', 'credits_text: Thanks', 'actions:', '  - type: reset', '  - type: wake_sequence', '    target: start'].join('\n')),
    },
    { extra: assets, config: { restart: 'wake', defaultMusic: 'tune.mp3' } },
  );

  it('compiles scene presentation with asset paths from the game root', () => {
    expect(story.scenes.start).toMatchObject({
      id: 'start',
      file: 'scenes/start.md',
      background: 'assets/bg/room.png',
      music: 'assets/music/tune.mp3',
      sprites: [
        { file: 'assets/char/cat.png', x: null, y: null },
        { file: 'assets/char/cat.png', x: 10, y: 20, scale: 1.5 },
      ],
      variants: [['Hello.', 'Second block.']],
      ending: null,
      readTracking: 'normal',
    });
    expect(story.defaultMusic).toBe('assets/music/tune.mp3');
  });

  it('compiles scene effects in the order clear, set, key flags, items added, items used', () => {
    expect(story.scenes.start?.effects).toEqual([
      { kind: 'setFlag', flag: 'met' },
      { kind: 'setKeyFlag', flag: 'seen_intro' },
      { kind: 'addItem', item: 'Lamp', itemKind: 'key', count: 1 },
      { kind: 'addItem', item: 'Coin', itemKind: 'consumable', count: 3 },
    ]);
    expect(story.scenes.middle?.effects).toEqual([
      { kind: 'clearFlag', flag: 'met' },
      { kind: 'removeItem', item: 'Lamp' },
    ]);
  });

  it('compiles choices: label without annotations, requirements, effects, sound', () => {
    expect(story.scenes.start?.choices).toEqual([
      {
        label: 'Take it',
        target: 'middle',
        requires: { flags: [{ name: 'met', negated: false }, { name: 'gone', negated: true }], items: [{ name: 'Coin', negated: false }], skills: [] },
        effects: [{ kind: 'setFlag', flag: 'took' }, { kind: 'removeItem', item: 'Coin' }],
        sfx: 'assets/sfx/click.mp3',
        annotations: {},
      },
      {
        label: 'Leave',
        target: 'end',
        requires: { flags: [], items: [{ name: 'Lamp', negated: false }], skills: [{ name: 'Fly', negated: true }] },
        effects: [],
        sfx: null,
        annotations: {},
      },
    ]);
  });

  it('compiles actions with their module and defaults filled in', () => {
    expect(story.scenes.middle?.actions).toEqual([
      { module: 'core', type: 'grant_skill', data: { skill: 'Fly' } },
      { module: 'core', type: 'goto', data: { target: 'end', requires: [{ name: 'took', negated: false }, { name: 'gone', negated: false }], require_items: [], require_skills: [] } },
      { module: 'core', type: 'goto', data: { target: 'start', requires: [], require_items: [], require_skills: [] } },
    ]);
    expect(story.scenes.wake?.actions[1]?.data).toEqual({ target: 'start', wait_duration: 1500, fade_duration: 4000 });
  });

  it('compiles an ending, random texts, flavour texts and display switches', () => {
    expect(story.scenes.end).toMatchObject({ ending: { title: 'ENDING: Done', restart: true }, cause: 'fell' });
    expect(story.scenes.wake).toMatchObject({
      variants: [['One.', 'Two.'], ['Three.']],
      flavors: [
        { text: 'Plain.', cause: null },
        { text: 'You fell.', cause: 'fell' },
      ],
      readTracking: 'none',
      hideTextBox: true,
      caption: 'Thanks',
      ending: null,
    });
  });

  it('lists every text the player can see with role, slot and origin', () => {
    const result = compileScenes({ start: scene('id: start\nending_title: Fin', 'Hello.\n\n### Choices\n\n- Go → start') });
    expect(result.texts).toEqual([
      { text: 'Fin', role: 'ui', slot: 'endingTitle', paged: false, what: 'ending title', line: 3, scene: 'start', file: 'scenes/start.md' },
      { text: 'Hello.', role: 'story', slot: 'story', paged: true, what: 'block 1', line: 6, scene: 'start', file: 'scenes/start.md' },
      { text: 'Go', role: 'ui', slot: 'choice', paged: false, what: 'choice 1', line: 10, scene: 'start', file: 'scenes/start.md' },
      { text: 'The end', role: 'ui', slot: 'endingTitle', paged: false, what: 'default ending title', line: 0, scene: null, file: '(game config)' },
    ]);
  });

  it('lists every asset the story names once', () => {
    const result = compileScenes({ start: scene('id: start\nbg: room.png\nchars:\n  - cat.png\n  - cat.png', 'Hi.') }, { extra: assets });
    expect(result.assets).toEqual(['assets/bg/room.png', 'assets/char/cat.png']);
  });
});

describe('compileStory: errors that fail the build', () => {
  const failing = (scenes: Record<string, string>, options: Parameters<typeof compileScenes>[1] = {}) => {
    const result = compileScenes(scenes, options);
    expect(result.story).toBeNull();
    return result.diagnostics;
  };

  it('unknown choice target', () => {
    const problem = find(failing({ start: scene('id: start', 'Hi.\n\n### Choices\n\n- Go → nowhere') }), 'unknown-target');
    expect(problem).toMatchObject({ severity: 'error', file: 'scenes/start.md', line: 9 });
    expect(problem.message).toBe('choice 1 target "nowhere" is not a scene');
  });

  it('unknown action target', () => {
    const problem = find(failing({ start: scene('id: start\nactions:\n  - type: goto\n    target: nowhere', 'Hi.') }), 'unknown-target');
    expect(problem).toMatchObject({ file: 'scenes/start.md', line: 5 });
    expect(problem.message).toBe('goto target "nowhere" is not a scene');
  });

  it('unknown start or restart scene of the game', () => {
    const problems = failing({ start: END.replace('id: end', 'id: start') }, { config: { restart: 'gone' } });
    expect(find(problems, 'unknown-target')).toMatchObject({ file: '(game config)', message: `The game's restart scene "gone" is not a scene` });
  });

  it('missing asset file', () => {
    const problem = find(failing({ start: scene('id: start\nbg: lost.png', 'Hi.') }), 'missing-asset');
    expect(problem).toMatchObject({ file: 'scenes/start.md', line: 3 });
    expect(problem.message).toBe('background file "lost.png" does not exist (looked for assets/bg/lost.png)');
  });

  it('missing default music file', () => {
    const problem = find(failing({ start: scene('id: start', 'Hi.') }, { config: { defaultMusic: 'none.mp3' } }), 'missing-asset');
    expect(problem.file).toBe('(game config)');
  });

  it('asset path that leaves the game folder', () => {
    const problem = find(failing({ start: scene('id: start\nbg: ../../../secret.png', 'Hi.') }), 'missing-asset');
    expect(problem.message).toMatch(/not a file inside the game folder/);
  });

  it('unknown frontmatter field', () => {
    const problem = find(failing({ start: scene('id: start\nbackgroud: room.png', 'Hi.') }), 'unknown-field');
    expect(problem).toMatchObject({ file: 'scenes/start.md', line: 3 });
    expect(problem.message).toMatch(/"backgroud"/);
  });

  it('unknown field of an action', () => {
    const problem = find(failing({ start: scene('id: start\nactions:\n  - type: goto\n    target: start\n    speed: 3', 'Hi.') }), 'unknown-field');
    expect(problem.line).toBe(6);
  });

  it('unknown field of a sprite or item entry', () => {
    const problem = find(failing({ start: scene('id: start\nadd_items:\n  - name: Lamp\n    colour: red', 'Hi.') }), 'unknown-field');
    expect(problem.line).toBe(5);
  });

  it('unknown action type', () => {
    const problem = find(failing({ start: scene('id: start\nactions:\n  - type: teleport\n    target: start', 'Hi.') }), 'unknown-action');
    expect(problem.line).toBe(4);
    expect(problem.message).toMatch(/Known types: .*goto/);
  });

  it('unknown choice annotation', () => {
    const problem = find(failing({ start: scene('id: start', 'Hi.\n\n### Choices\n\n- Go (needs: key) → start') }), 'unknown-annotation');
    expect(problem.line).toBe(9);
  });

  it('missing required field', () => {
    const problems = failing({ start: scene('id: start\nactions:\n  - type: roll_dice\n    dice: d20\n    success_target: start\n    failure_target: start', 'Hi.') });
    expect(find(problems, 'missing-field').message).toMatch(/"threshold"/);
  });

  it('missing scene id', () => {
    expect(find(failing({ start: scene('bg: room.png', 'Hi.') }, { extra: { 'assets/bg/room.png': '' } }), 'missing-field').message).toMatch(/"id"/);
  });

  it.each([
    ['a number field with text', 'actions:\n  - type: roll_dice\n    dice: d20\n    threshold: high\n    success_target: start\n    failure_target: start'],
    ['a number below its minimum', 'actions:\n  - type: roll_dice\n    dice: d20\n    threshold: 0\n    success_target: start\n    failure_target: start'],
    ['dice that are not dN', 'actions:\n  - type: roll_dice\n    dice: twenty\n    threshold: 3\n    success_target: start\n    failure_target: start'],
    ['a boolean field with another word', 'no_restart: maybe'],
    ['a list field with a single value', 'set_flags: met'],
    ['a text field with a list', 'ending_title:\n  - a'],
    ['an item type outside its values', 'add_items:\n  - name: Coin\n    type: shiny'],
    ['actions that are not a list', 'actions: goto'],
    ['an action without a type', 'actions:\n  - target: start'],
    ['an empty flag term', 'actions:\n  - type: goto\n    target: start\n    requires: a, , b'],
  ])('wrong type: %s', (_, frontmatter) => {
    expect(codes(failing({ start: scene(`id: start\n${frontmatter}`, 'Hi.') }), 'error')).toContain('wrong-type');
  });

  it('choice without an arrow, without a label, or with two words as target', () => {
    for (const line of ['- Go to start', '- (requires: a) → start', '- Go → start now']) {
      expect(codes(failing({ start: scene('id: start', `Hi.\n\n### Choices\n\n${line}`) }), 'error')).toContain('choice-syntax');
    }
  });

  it('text blocks next to random_texts', () => {
    expect(find(failing({ start: scene('id: start\nrandom_texts:\n  - One.', 'Also this.') }), 'text-conflict').line).toBe(7);
  });

  it('two files with the same scene id', () => {
    const problems = failing({ start: scene('id: start', 'Hi.'), other: scene('id: start', 'Again.') });
    expect(find(problems, 'duplicate-id').message).toBe('Scene id "start" is already used by scenes/other.md');
  });

  it('more choices at once than the screen has buttons', () => {
    const choices = ['a', 'b', 'c'].map((label) => `- ${label} → start`).join('\n');
    const problem = find(failing({ start: scene('id: start', `Hi.\n\n### Choices\n\n${choices}`) }, { choiceSlots: 2 }), 'too-many-choices');
    expect(problem.message).toBe('Up to 3 choices can be offered at once, the screen has 2 choice buttons');
  });

  it('a scenes folder without scene files', () => {
    expect(codes(failing({}), 'error')).toContain('no-scenes');
  });

  it('frontmatter syntax errors keep their line', () => {
    expect(find(failing({ start: scene('id: start\ntitle: a: b', 'Hi.') }), 'frontmatter-syntax').line).toBe(3);
  });
});

describe('compileStory: warnings', () => {
  const warned = (scenes: Record<string, string>) => {
    const result = compileScenes(scenes);
    expect(result.story).not.toBeNull();
    return result.diagnostics;
  };

  it('flag read but never set', () => {
    const problem = find(warned({ start: scene('id: start', 'Hi.\n\n### Choices\n\n- Go (requires: ghost) → start') }), 'flag-never-set');
    expect(problem).toMatchObject({ severity: 'warning', file: 'scenes/start.md', line: 9, message: 'Flag "ghost" is read here but never set anywhere' });
  });

  it('flag set but never read', () => {
    const problem = find(warned({ start: scene('id: start\nset_flags:\n  - lonely', 'Hi.') }), 'flag-never-read');
    expect(problem).toMatchObject({ severity: 'warning', line: 4, message: 'Flag "lonely" is set here but never read anywhere' });
  });

  it('a flag set as key flag or by a choice counts as set; a negated read counts as read', () => {
    const diagnostics = warned({
      start: scene('id: start\nset_key_flags:\n  - k', 'Hi.\n\n### Choices\n\n- A (requires: !k) (sets: s) → start\n- B (requires: s) → start'),
    });
    expect(diagnostics).toEqual([]);
  });

  it('clearing a flag is neither a read nor a write', () => {
    const diagnostics = warned({ start: scene('id: start\nclear_flags:\n  - x', 'Hi.') });
    expect(diagnostics).toEqual([]);
  });

  it('item, skill and ending cause read but never set', () => {
    const diagnostics = warned({
      start: scene('id: start\nrandom_flavor:\n  - text: Ouch.\n    requires: fell', 'Hi.\n\n### Choices\n\n- A (uses: Coin) → start\n- B (require_skills: Fly) → start'),
    });
    expect(codes(diagnostics, 'warning').sort()).toEqual(['cause-never-set', 'item-never-set', 'skill-never-set']);
  });

  it('each name is reported once, at its first use', () => {
    const diagnostics = warned({ start: scene('id: start', 'Hi.\n\n### Choices\n\n- A (requires: ghost) → start\n- B (requires: ghost) → start') });
    expect(diagnostics.filter((d) => d.code === 'flag-never-set').map((d) => d.line)).toEqual([9]);
  });

  it('unreachable scene', () => {
    const problem = find(warned({ start: scene('id: start', 'Hi.'), island: scene('id: island', 'Alone.') }), 'unreachable-scene');
    expect(problem).toMatchObject({ severity: 'warning', file: 'scenes/island.md', message: 'Scene "island" cannot be reached from the start scene' });
  });

  it('a scene reached only through an action or from the restart scene is reachable', () => {
    const result = compileScenes(
      { start: scene('id: start\nactions:\n  - type: goto\n    target: b', 'Hi.'), b: scene('id: b', 'B.'), again: scene('id: again', 'Again.') },
      { config: { restart: 'again' } },
    );
    expect(result.diagnostics).toEqual([]);
  });

  it('scene id that differs from the file name', () => {
    expect(find(warned({ start: scene('id: start', 'Hi.\n\n### Choices\n\n- Go → Other'), other: scene('id: Other', 'Hi.') }), 'id-mismatch').file).toBe('scenes/other.md');
  });

  it('ending fields on a scene that is not an ending', () => {
    const problem = find(warned({ start: scene('id: start\nending_title: Fin', 'Hi.\n\n### Choices\n\n- Go → start') }), 'ending-field-ignored');
    expect(problem.line).toBe(3);
  });
});

describe('module schemas', () => {
  const pets: ModuleSchema = {
    id: 'pets',
    actions: { adopt: { pet: f.enumOf(['cat', 'dog']), home: f.scene('adoption target'), treat: f.optional(f.name('item', 'read'), null) } },
    choiceAnnotations: { mood: f.enumOf(['happy', 'sad']) },
  };
  const modules = [coreSchema, pets];

  it('a module declares its own actions and choice annotations', () => {
    const story = storyOf(
      { start: scene('id: start\nadd_items:\n  - Fish\nactions:\n  - type: adopt\n    pet: cat\n    home: start\n    treat: Fish', 'Hi.\n\n### Choices\n\n- Pet it (mood: happy) → start') },
      { modules },
    );
    expect(story.scenes.start?.actions).toEqual([{ module: 'pets', type: 'adopt', data: { pet: 'cat', home: 'start', treat: 'Fish' } }]);
    expect(story.scenes.start?.choices[0]).toMatchObject({ label: 'Pet it', annotations: { mood: 'happy' } });
  });

  it('module fields are validated like core fields', () => {
    const result = compileScenes({ start: scene('id: start\nactions:\n  - type: adopt\n    pet: fish\n    home: moon\n    cage: big', 'Hi.') }, { modules });
    expect(codes(result.diagnostics, 'error').sort()).toEqual(['unknown-field', 'unknown-target', 'wrong-type']);
  });

  it('without the module its action type is unknown', () => {
    const result = compileScenes({ start: scene('id: start\nactions:\n  - type: adopt\n    pet: cat\n    home: start', 'Hi.') });
    expect(codes(result.diagnostics, 'error')).toEqual(['unknown-action']);
  });

  it('two modules cannot declare the same action type', () => {
    expect(() => compileScenes({ start: scene('id: start', 'Hi.') }, { modules: [coreSchema, pets, { ...pets, id: 'pets2', choiceAnnotations: {} }] })).toThrow(/declared by pets and pets2/);
  });
});

describe('maxSimultaneousChoices', () => {
  const choice = (flags: string): Parameters<typeof maxSimultaneousChoices>[0][number] => ({
    label: flags,
    target: 't',
    requires: { flags: flags === '' ? [] : flags.split(',').map((term) => ({ name: term.replace('!', ''), negated: term.startsWith('!') })), items: [], skills: [] },
    effects: [],
    sfx: null,
    annotations: {},
  });

  it('counts choices that exclude each other once', () => {
    expect(maxSimultaneousChoices([choice('a'), choice('!a'), choice('')])).toBe(2);
    expect(maxSimultaneousChoices([choice('a'), choice('b'), choice('')])).toBe(3);
    expect(maxSimultaneousChoices([choice('a,!b'), choice('b,!a'), choice('!a,!b'), choice('a,b')])).toBe(1);
    expect(maxSimultaneousChoices([])).toBe(0);
  });
});
