/**
 * Extracts the story text blocks of the Andi game's scenes into a fixture.
 *
 * Usage: node scripts/extract-andi-blocks.ts [path to andi-escape-from-rennweg]
 *
 * A scene file is YAML frontmatter, then text blocks separated by `---` lines,
 * then an optional `### Choices` section. Inside a block a blank line starts a
 * new paragraph (kept as a forced line break) and a single newline is a space.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface SceneBlocks {
  id: string;
  blocks: string[];
}

const here = dirname(fileURLToPath(import.meta.url));
const andiRoot = resolve(process.argv[2] ?? join(here, '..', '..', 'andi-escape-from-rennweg'));
const scenesDir = join(andiRoot, 'scenes');

function extract(file: string): SceneBlocks {
  const lines = readFileSync(join(scenesDir, file), 'utf8').replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') throw new Error(`${file}: no frontmatter`);
  const frontmatterEnd = lines.indexOf('---', 1);
  if (frontmatterEnd === -1) throw new Error(`${file}: frontmatter is not closed`);

  const blocks: string[] = [];
  let paragraphs: string[] = [];
  let paragraph: string[] = [];
  const endParagraph = (): void => {
    if (paragraph.length > 0) paragraphs.push(paragraph.join(' '));
    paragraph = [];
  };
  const endBlock = (): void => {
    endParagraph();
    if (paragraphs.length > 0) blocks.push(paragraphs.join('\n'));
    paragraphs = [];
  };

  for (const raw of lines.slice(frontmatterEnd + 1)) {
    const line = raw.trim();
    if (line.startsWith('### ')) break;
    if (line === '---') endBlock();
    else if (line === '') endParagraph();
    else paragraph.push(line);
  }
  endBlock();
  return { id: file.replace(/\.md$/, ''), blocks };
}

const files = readdirSync(scenesDir).filter((name) => name.endsWith('.md')).sort();
const scenes = files.map(extract);
const out = join(here, '..', 'fixtures', 'andi-blocks.json');
writeFileSync(out, `${JSON.stringify({ scenes }, null, 1)}\n`);
const blockCount = scenes.reduce((sum, scene) => sum + scene.blocks.length, 0);
const charCount = scenes.reduce((sum, scene) => sum + scene.blocks.join('').length, 0);
console.log(`${scenes.length} scenes, ${blockCount} blocks, ${charCount} characters -> ${out}`);
