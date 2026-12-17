import type { FontCoverage } from './font-chain.ts';
import type { TextStyle } from './style.ts';

/** How emphasis markup changes the base style. Set by the theme. */
export interface EmphasisStyle {
  readonly weight?: number;
  readonly italic?: boolean;
  readonly color?: string;
}

/** Everything the parser needs to turn markup into resolved styles. */
export interface MarkupContext {
  readonly base: TextStyle;
  readonly bold: EmphasisStyle;
  readonly italic: EmphasisStyle;
  /** Named colours usable as `{color=name}`. */
  readonly palette: Readonly<Record<string, string>>;
  /** Keyword classes usable as `{k=name}`. */
  readonly keywords: Readonly<Record<string, EmphasisStyle>>;
  /** Reveal speed in characters per second outside any `{cps}` tag. */
  readonly cps: number;
  /** Families tried, in order, for a character the style's own family lacks. */
  readonly fallbackFamilies: readonly string[];
  readonly coverage: FontCoverage;
}

export type Token =
  | { readonly kind: 'text'; readonly text: string; readonly style: TextStyle; readonly cps: number }
  /** Timed pause before the next character: `{w=0.5}`. */
  | { readonly kind: 'pause'; readonly seconds: number }
  /** Reveal stops before the next character until the player advances: `{w}`. */
  | { readonly kind: 'hold' }
  /** Forced line break: a newline in the source. */
  | { readonly kind: 'break' };

export class MarkupError extends Error {
  readonly position: number;

  constructor(message: string, source: string, position: number) {
    const excerpt = source.slice(Math.max(0, position - 20), position + 20).replace(/\n/g, '⏎');
    super(`${message} at ${position}: "…${excerpt}…"`);
    this.name = 'MarkupError';
    this.position = position;
  }
}

interface StyleState {
  bold: boolean;
  italic: boolean;
  colors: string[];
  keywords: string[];
  cps: number[];
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const WHITESPACE = /\s/;

function isSpaceOrEdge(char: string | undefined): boolean {
  return char === undefined || WHITESPACE.test(char);
}

/**
 * Parses inline markup into tokens with resolved styles.
 *
 * Markup: `**bold**`, `*italic*`, `{color=name|#hex}…{/color}`, `{k=name}…{/k}`,
 * `{cps=N}…{/cps}`, `{w}`, `{w=seconds}`, backslash escapes, newline = forced
 * line break. Emphasis follows the CommonMark flanking idea: an asterisk run
 * with whitespace on both sides is literal text.
 */
export function parseMarkup(source: string, context: MarkupContext): Token[] {
  const tokens: Token[] = [];
  const state: StyleState = { bold: false, italic: false, colors: [], keywords: [], cps: [] };
  const styles = new Map<string, TextStyle>();
  let text = '';

  const currentStyle = (): TextStyle => {
    const color = state.colors.at(-1) ?? null;
    const keyword = state.keywords.at(-1) ?? null;
    const key = `${state.bold ? 'b' : ''}${state.italic ? 'i' : ''}|${color ?? ''}|${keyword ?? ''}`;
    let style = styles.get(key);
    if (style === undefined) {
      const layers: EmphasisStyle[] = [];
      if (keyword !== null) layers.push(context.keywords[keyword] ?? {});
      if (state.italic) layers.push(context.italic);
      if (state.bold) layers.push(context.bold);
      if (color !== null) layers.push({ color });
      let weight = context.base.weight;
      let italic = context.base.italic;
      let resolvedColor = context.base.color;
      for (const layer of layers) {
        weight = layer.weight ?? weight;
        italic = layer.italic ?? italic;
        resolvedColor = layer.color ?? resolvedColor;
      }
      style = Object.freeze({
        family: context.base.family,
        sizePx: context.base.sizePx,
        weight,
        italic,
        color: resolvedColor,
        keyword,
      });
      styles.set(key, style);
    }
    return style;
  };

  const flush = (): void => {
    if (text !== '') {
      tokens.push({ kind: 'text', text, style: currentStyle(), cps: state.cps.at(-1) ?? context.cps });
      text = '';
    }
  };

  const parsePositive = (raw: string, what: string, at: number): number => {
    const value = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(value) || value <= 0) {
      throw new MarkupError(`${what} needs a positive number, got "${raw}"`, source, at);
    }
    return value;
  };

  const closeTag = (stack: unknown[], tag: string, at: number): void => {
    if (stack.length === 0) throw new MarkupError(`{/${tag}} without {${tag}=…}`, source, at);
    flush();
    stack.pop();
  };

  const applyTag = (body: string, at: number): void => {
    const eq = body.indexOf('=');
    const name = eq === -1 ? body : body.slice(0, eq);
    const value = eq === -1 ? null : body.slice(eq + 1);
    switch (name) {
      case 'w':
        flush();
        tokens.push(value === null ? { kind: 'hold' } : { kind: 'pause', seconds: parsePositive(value, '{w=…}', at) });
        return;
      case 'cps':
        if (value === null) throw new MarkupError('{cps} needs a value', source, at);
        flush();
        state.cps.push(parsePositive(value, '{cps=…}', at));
        return;
      case '/cps':
        closeTag(state.cps, 'cps', at);
        return;
      case 'color': {
        if (value === null) throw new MarkupError('{color} needs a value', source, at);
        const color = HEX_COLOR.test(value) ? value : context.palette[value];
        if (color === undefined) throw new MarkupError(`Unknown colour "${value}"`, source, at);
        flush();
        state.colors.push(color);
        return;
      }
      case '/color':
        closeTag(state.colors, 'color', at);
        return;
      case 'k':
        if (value === null || !(value in context.keywords)) {
          throw new MarkupError(`Unknown keyword class "${value ?? ''}"`, source, at);
        }
        flush();
        state.keywords.push(value);
        return;
      case '/k':
        closeTag(state.keywords, 'k', at);
        return;
      default:
        throw new MarkupError(`Unknown tag {${body}}`, source, at);
    }
  };

  const applyAsterisks = (count: number, at: number): void => {
    const canOpen = !isSpaceOrEdge(source[at + count]);
    const canClose = !isSpaceOrEdge(source[at - 1]);
    if (count > 3 || (!canOpen && !canClose)) {
      text += '*'.repeat(count);
      return;
    }
    const toggle = (key: 'bold' | 'italic'): void => {
      if (state[key] ? !canClose : !canOpen) {
        throw new MarkupError(`Asterisks cannot ${state[key] ? 'close' : 'open'} ${key} here`, source, at);
      }
      flush();
      state[key] = !state[key];
    };
    if (count >= 2) toggle('bold');
    if (count % 2 === 1) toggle('italic');
  };

  let i = 0;
  while (i < source.length) {
    const char = source[i] as string;
    if (char === '\\') {
      const next = source[i + 1];
      if (next === undefined) throw new MarkupError('Backslash at end of text', source, i);
      text += next;
      i += 2;
    } else if (char === '{') {
      const end = source.indexOf('}', i);
      if (end === -1) throw new MarkupError('Unclosed {', source, i);
      applyTag(source.slice(i + 1, end), i);
      i = end + 1;
    } else if (char === '}') {
      throw new MarkupError('} without {', source, i);
    } else if (char === '*') {
      let count = 1;
      while (source[i + count] === '*') count++;
      applyAsterisks(count, i);
      i += count;
    } else if (char === '\n') {
      flush();
      tokens.push({ kind: 'break' });
      i += 1;
    } else {
      text += char;
      i += 1;
    }
  }
  flush();

  if (state.bold) throw new MarkupError('Bold is never closed', source, source.length);
  if (state.italic) throw new MarkupError('Italic is never closed', source, source.length);
  if (state.colors.length > 0) throw new MarkupError('{color} is never closed', source, source.length);
  if (state.keywords.length > 0) throw new MarkupError('{k} is never closed', source, source.length);
  if (state.cps.length > 0) throw new MarkupError('{cps} is never closed', source, source.length);
  return tokens;
}
