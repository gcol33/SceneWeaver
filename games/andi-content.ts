import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import type { GameContent } from '../src/compiler/node.ts';
import type { StoryText } from '../src/compiler/compile.ts';

/** Read literal game data without executing any of the game's scripts. */
function literal(node: ts.Expression): unknown {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -Number(literal(node.operand));
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) {
    const data: Record<string, unknown> = {};
    for (const field of node.properties) {
      if (!ts.isPropertyAssignment(field) || !(ts.isIdentifier(field.name) || ts.isStringLiteral(field.name))) throw new Error('Expected named data field');
      const value = field.initializer;
      if (ts.isFunctionExpression(value) && field.name.text === 'check') {
        const ret = value.body.statements[0];
        const expr = ret && ts.isReturnStatement(ret) && ret.expression;
        if (!expr || !ts.isPrefixUnaryExpression(expr) || expr.operator !== ts.SyntaxKind.ExclamationToken ||
            !ts.isCallExpression(expr.operand) || !ts.isIdentifier(expr.operand.expression)) throw new Error('Invalid card condition');
        const condition = expr.operand.expression.text;
        if (condition !== 'hasSkill' && condition !== 'hasItem') throw new Error(condition);
        data[condition] = literal(expr.operand.arguments[0] as ts.Expression);
      } else data[field.name.text] = literal(value);
    }
    return data;
  }
  throw new Error('Expected literal, found ' + ts.SyntaxKind[node.kind]);
}

export function andiContent(root: string): GameContent {
  const values: Record<string, unknown> = {};
  const texts: StoryText[] = [];
  const assets = ['assets/tarot/card_back.svg'];
  const collect = (file: string, ...names: string[]) => {
    const source = ts.createSourceFile(file, readFileSync(join(root, 'js', file), 'utf8'), ts.ScriptTarget.Latest);
    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && names.includes(node.name.text) && node.initializer) {
        values[node.name.text] = literal(node.initializer);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    for (const name of names) if (!values[name]) throw new Error(file + ' missing ' + name);
  };
  collect('tuning.js', 'TUNING');
  const { combat, ai } = (values.TUNING as { battle: { combat: unknown; ai: unknown } }).battle;
  values.combat = combat;
  values.ai = ai;
  delete values.TUNING;
  collect('enemies.js', 'enemies');
  collect('summons.js', 'summonDefinitions');
  collect('player.js', 'playerConfig');
  collect('modules/battle/battle-data.js', 'typeChart', 'statusEffects', 'skills', 'terrainTypes', 'battleItems', 'limitBreaks', 'passiveTypes', 'dialogueTriggers');
  collect('modules/memory/index.js', 'MEMORY_DATA');
  collect('engine.js', 'tarotCards');
  const label = (text: string, slot = 'log') =>
    texts.push({ text, slot, role: 'ui', file: 'andi', scene: null, line: 0, paged: false, what: 'module text' });
  for (const card of values.tarotCards as { image: string; name: string; flavor: string; hint: string }[]) {
    assets.push('assets/tarot/' + card.image);
    label(card.name);
    label(card.flavor);
    label(card.hint);
  }
  for (const [name, memory] of Object.entries(values.MEMORY_DATA as Record<string, { text: string[] }>)) {
    label(name);
    memory.text.forEach(line => label(line));
  }
  const triggers = values.dialogueTriggers as Record<string, string[]>;
  const common = Object.fromEntries(Object.entries(triggers)
    .filter(([key]) => key.startsWith('enemy_attack_')).map(([key, lines]) => [key.slice('enemy_'.length), lines]));
  delete values.dialogueTriggers;
  type Enemy = { dialogue: Record<string, string[]>; phases?: { sprite: string; dialogue?: string; music?: string }[] };
  const speech = new Set<string>();
  for (const enemy of Object.values(values.enemies as Record<string, Enemy>)) {
    enemy.dialogue = { ...common, ...enemy.dialogue };
    for (const lines of Object.values(enemy.dialogue)) for (const line of lines) speech.add(line);
    for (const phase of enemy.phases?.slice(1) ?? []) {
      assets.push('assets/char/' + phase.sprite);
      if (phase.dialogue) speech.add(phase.dialogue);
      if (phase.music) {
        const path = 'assets/music/' + phase.music;
        if (existsSync(join(root, path))) {
          phase.music = path;
          assets.push(path);
        } else delete phase.music;
      }
    }
  }
  for (const line of speech) label(line, 'taunt');
  const { skills } = values.playerConfig as { skills: { id: string; name: string; consumesItem?: boolean }[] };
  for (const skill of skills) {
    if (skill.id === 'coal_dust') skill.consumesItem = true;
    label(skill.name, 'control');
  }
  return { values, texts, assets };
}
