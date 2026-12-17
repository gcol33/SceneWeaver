import { describe, expect, it } from 'vitest';
import { Diagnostics } from '../../src/compiler/diagnostics.ts';
import { splitSceneFile } from '../../src/compiler/scene-file.ts';
import { find } from '../support/game-fixture.ts';

function split(source: string) {
  const diagnostics = new Diagnostics();
  return { file: splitSceneFile('scenes/a.md', source, diagnostics), diagnostics: diagnostics.list() };
}

describe('splitSceneFile', () => {
  it('splits frontmatter, text blocks and choices, each with its line', () => {
    const source = ['---', 'id: a', '---', '', 'First line', 'continues here.', '', 'Second paragraph.', '', '---', '', 'Second block.', '', '### Choices', '', '- Go → b', '- Stay → a', ''].join('\n');
    const { file, diagnostics } = split(source);
    expect(diagnostics).toEqual([]);
    expect(file?.blocks).toEqual([
      { text: 'First line continues here.\n\nSecond paragraph.', line: 5 },
      { text: 'Second block.', line: 12 },
    ]);
    expect(file?.choices).toEqual([
      { text: 'Go → b', line: 16 },
      { text: 'Stay → a', line: 17 },
    ]);
  });

  it('reads Windows line endings and a byte order mark', () => {
    const { file, diagnostics } = split('\uFEFF---\r\nid: a\r\n---\r\n\r\nText.\r\n');
    expect(diagnostics).toEqual([]);
    expect(file?.blocks).toEqual([{ text: 'Text.', line: 5 }]);
  });

  it('accepts a scene without text or choices', () => {
    const { file } = split('---\nid: a\n---\n');
    expect(file?.blocks).toEqual([]);
    expect(file?.choices).toEqual([]);
  });

  it('reports a file without frontmatter', () => {
    const { file, diagnostics } = split('Just text.');
    expect(file).toBeNull();
    expect(find(diagnostics, 'no-frontmatter')).toMatchObject({ file: 'scenes/a.md', line: 1, severity: 'error' });
  });

  it('reports frontmatter that is never closed', () => {
    expect(find(split('---\nid: a\n').diagnostics, 'no-frontmatter').message).toMatch(/not closed/);
  });

  it('reports a frontmatter syntax error at its line', () => {
    const { file, diagnostics } = split('---\nid: a\nbad line\n---\n');
    expect(file).toBeNull();
    expect(find(diagnostics, 'frontmatter-syntax').line).toBe(3);
  });

  it('reports a choice line without a dash', () => {
    expect(find(split('---\nid: a\n---\nText.\n### Choices\nGo → b\n').diagnostics, 'choice-syntax').line).toBe(6);
  });

  it('reports a heading other than the choices heading', () => {
    expect(find(split('---\nid: a\n---\n## Notes\nText.\n').diagnostics, 'unknown-section').line).toBe(4);
  });
});
