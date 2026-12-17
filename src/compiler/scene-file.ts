import { Diagnostics } from './diagnostics.ts';
import { parseYaml, YamlError, type YamlMap } from './yaml.ts';

export interface SourceBlock {
  /** Paragraphs separated by a blank line; a single line break in the source is a space. */
  readonly text: string;
  readonly line: number;
}

export interface SourceChoice {
  /** The line without its leading dash. */
  readonly text: string;
  readonly line: number;
}

/** A scene file split into its parts, nothing interpreted yet. */
export interface SceneFile {
  readonly file: string;
  readonly frontmatter: YamlMap;
  readonly blocks: readonly SourceBlock[];
  readonly choices: readonly SourceChoice[];
}

const CHOICES_HEADING = /^###\s*Choices\s*$/;

/**
 * Splits a scene file: YAML frontmatter between `---` lines, text blocks
 * separated by `---` lines, then an optional `### Choices` list. Returns null
 * after reporting when the file cannot be split.
 */
export function splitSceneFile(file: string, source: string, diagnostics: Diagnostics): SceneFile | null {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  if (lines[0]?.trim() !== '---') {
    diagnostics.error('no-frontmatter', file, 1, 'A scene file starts with a frontmatter block between two "---" lines');
    return null;
  }
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
  if (end === -1) {
    diagnostics.error('no-frontmatter', file, 1, 'The frontmatter block is not closed by a "---" line');
    return null;
  }

  let frontmatter: YamlMap;
  try {
    const node = parseYaml(lines.slice(1, end).join('\n'), 2);
    if (node.kind !== 'map') throw new YamlError('The frontmatter must be "key: value" lines', node.line);
    frontmatter = node;
  } catch (error) {
    if (!(error instanceof YamlError)) throw error;
    diagnostics.error('frontmatter-syntax', file, error.line, error.message);
    return null;
  }

  const blocks: SourceBlock[] = [];
  const choices: SourceChoice[] = [];
  let paragraphs: string[] = [];
  let paragraph: string[] = [];
  let blockLine = 0;
  let inChoices = false;

  const endParagraph = (): void => {
    if (paragraph.length > 0) paragraphs.push(paragraph.join(' '));
    paragraph = [];
  };
  const endBlock = (): void => {
    endParagraph();
    if (paragraphs.length > 0) blocks.push({ text: paragraphs.join('\n\n'), line: blockLine });
    paragraphs = [];
  };

  for (let i = end + 1; i < lines.length; i++) {
    const text = (lines[i] as string).trim();
    const line = i + 1;
    if (inChoices) {
      if (text === '') continue;
      if (text.startsWith('-')) choices.push({ text: text.slice(1).trim(), line });
      else diagnostics.error('choice-syntax', file, line, `A choice is written "- Label → scene_id", got: ${text}`);
    } else if (CHOICES_HEADING.test(text)) {
      endBlock();
      inChoices = true;
    } else if (text.startsWith('#')) {
      diagnostics.error('unknown-section', file, line, `Unknown heading "${text}". The only section is "### Choices"`);
    } else if (text === '---') {
      endBlock();
    } else if (text === '') {
      endParagraph();
    } else {
      if (paragraphs.length === 0 && paragraph.length === 0) blockLine = line;
      paragraph.push(text);
    }
  }
  if (!inChoices) endBlock();
  return { file, frontmatter, blocks, choices };
}

const ANNOTATION = /\(([A-Za-z_]+):\s*([^()]*)\)/g;
const ARROW = /\s(?:→|->)\s/g;

export function splitChoice(source: SourceChoice, diagnostics: {
  error(code: string, line: number, message: string): void;
}) {
  const arrow = [...source.text.matchAll(ARROW)].at(-1);
  if (!arrow) {
    diagnostics.error('choice-syntax', source.line, 'A choice is written "- Label → scene_id", got: ' + source.text);
    return null;
  }
  const target = source.text.slice(arrow.index + arrow[0].length).trim();
  if (!target || /\s/.test(target)) {
    diagnostics.error('choice-syntax', source.line, 'The text after the arrow must be one scene id, got: "' + target + '"');
    return null;
  }
  const annotations: { name: string; text: string }[] = [];
  const label = source.text.slice(0, arrow.index).replace(ANNOTATION, (_match, name: string, text: string) => {
    annotations.push({ name, text: text.trim() });
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  return { target, label, annotations };
}
