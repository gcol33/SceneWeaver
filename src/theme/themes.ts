import type { FontSource, Theme } from './theme.ts';

function font(family: string, file: string, weight = 400): FontSource {
  return { family, url: `fonts/${file}`, weight, italic: false };
}

const PRESS_START = font('Press Start 2P', 'PressStart2P-Regular.ttf');
const VT323 = font('VT323', 'VT323-Regular.ttf');
const ORBITRON = font('Orbitron', 'Orbitron-Regular.ttf');
const ORBITRON_BOLD = font('Orbitron', 'Orbitron-Bold.ttf', 700);
const SHARE_TECH_MONO = font('Share Tech Mono', 'ShareTechMono-Regular.ttf');
const AUDIOWIDE = font('Audiowide', 'Audiowide-Regular.ttf');
const RIGHTEOUS = font('Righteous', 'Righteous-Regular.ttf');
const BANGERS = font('Bangers', 'Bangers-Regular.ttf');
/** Arrows, stars, check marks and other symbols the display fonts lack. */
const SYMBOLS = font('Noto Sans Symbols 2', 'NotoSansSymbols2-Regular.ttf');
const FALLBACK_FAMILIES = [SYMBOLS.family];

/** Themes of the Andi game ported to design tokens. */
export const THEMES: readonly Theme[] = [
  {
    id: 'nes',
    name: 'NES',
    fonts: [PRESS_START, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'Press Start 2P', sizePx: 28, weight: 400 },
    ui: { family: 'Press Start 2P', sizePx: 18, weight: 400 },
    colors: {
      stage: '#000000',
      panel: '#000000',
      panelBorder: '#fcfcfc',
      text: '#fcfcfc',
      dimText: '#7c7c7c',
      accent: '#f8d878',
      cursor: '#fcfcfc',
    },
    palette: { red: '#f83800', blue: '#0058f8', green: '#00a800', cyan: '#00e8d8' },
    bold: { color: '#f8d878' },
    italic: { color: '#00e8d8' },
    keywords: { item: { color: '#00a800' }, person: { color: '#f878f8' } },
    cps: 60,
  },
  {
    id: 'dos',
    name: 'DOS',
    fonts: [VT323, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'VT323', sizePx: 52, weight: 400 },
    ui: { family: 'VT323', sizePx: 36, weight: 400 },
    colors: {
      stage: '#000000',
      panel: '#0a0a0a',
      panelBorder: '#00ff00',
      text: '#00ff00',
      dimText: '#008800',
      accent: '#ffb000',
      cursor: '#00ff00',
    },
    palette: { amber: '#ffb000', red: '#ff5555', blue: '#5555ff' },
    bold: { color: '#ffb000' },
    italic: { color: '#00aaaa' },
    keywords: { item: { color: '#ffb000' }, person: { color: '#00aaaa' } },
    cps: 60,
  },
  {
    id: '80s',
    name: 'Synthwave',
    fonts: [ORBITRON, ORBITRON_BOLD, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'Orbitron', sizePx: 36, weight: 400 },
    ui: { family: 'Orbitron', sizePx: 22, weight: 700 },
    colors: {
      stage: '#0d0221',
      panel: '#1a0533',
      panelBorder: '#00d4ff',
      text: '#ffffff',
      dimText: '#c0c0c0',
      accent: '#ff1493',
      cursor: '#ff1493',
    },
    palette: { pink: '#ff1493', blue: '#00d4ff', yellow: '#ffff00' },
    bold: { weight: 700 },
    italic: { italic: true },
    keywords: { item: { color: '#ffff00', weight: 700 }, person: { color: '#00d4ff' } },
    cps: 60,
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    fonts: [SHARE_TECH_MONO, AUDIOWIDE, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'Share Tech Mono', sizePx: 40, weight: 400 },
    ui: { family: 'Audiowide', sizePx: 22, weight: 400 },
    colors: {
      stage: '#0a0a0f',
      panel: '#1a1a2e',
      panelBorder: '#00fff9',
      text: '#e0e0e0',
      dimText: '#8a8aa0',
      accent: '#fcee0a',
      cursor: '#ff00ff',
    },
    palette: { yellow: '#fcee0a', cyan: '#00fff9', magenta: '#ff00ff', red: '#ff003c' },
    bold: { color: '#fcee0a' },
    italic: { italic: true, color: '#00fff9' },
    keywords: { item: { color: '#fcee0a' }, person: { color: '#ff00ff' } },
    cps: 60,
  },
  {
    id: '70s',
    name: '70s',
    fonts: [RIGHTEOUS, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'Righteous', sizePx: 40, weight: 400 },
    ui: { family: 'Righteous', sizePx: 26, weight: 400 },
    colors: {
      stage: '#3b2314',
      panel: '#f4e4c1',
      panelBorder: '#c75b12',
      text: '#4a2c17',
      dimText: '#8a6a4a',
      accent: '#c75b12',
      cursor: '#c75b12',
    },
    palette: { orange: '#c75b12', olive: '#6b7a1f', brown: '#4a2c17' },
    bold: { color: '#c75b12' },
    italic: { italic: true },
    keywords: { item: { color: '#6b7a1f' }, person: { color: '#c75b12' } },
    cps: 60,
  },
  {
    id: 'dragonball',
    name: 'Dragon Ball',
    fonts: [BANGERS, SYMBOLS],
    fallbackFamilies: FALLBACK_FAMILIES,
    story: { family: 'Bangers', sizePx: 44, weight: 400 },
    ui: { family: 'Bangers', sizePx: 30, weight: 400 },
    colors: {
      stage: '#ff8c00',
      panel: '#1a1a2e',
      panelBorder: '#ff6b00',
      text: '#ffffff',
      dimText: '#b0b0c0',
      accent: '#ffd700',
      cursor: '#ffd700',
    },
    palette: { gold: '#ffd700', orange: '#ff6b00', blue: '#3a86ff' },
    bold: { color: '#ffd700' },
    italic: { color: '#ff6b00' },
    keywords: { item: { color: '#ffd700' }, person: { color: '#3a86ff' } },
    cps: 60,
  },
];

export function themeById(id: string): Theme {
  const theme = THEMES.find((candidate) => candidate.id === id);
  if (theme === undefined) throw new Error(`Unknown theme "${id}"`);
  return theme;
}
