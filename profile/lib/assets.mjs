import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');

const FONT_400_PATH = path.join(
  ROOT_DIR,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'
);
const FONT_700_PATH = path.join(
  ROOT_DIR,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'
);

let rawFont400 = null;
let rawFont700 = null;
const subsetCache = new Map();

export const MONO_FONT_STACK =
  "'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

/**
 * Generates @font-face CSS rules with base64-embedded WOFF2 subsets of JetBrains Mono
 * containing only the characters used in the given SVG card.
 * JetBrains Mono is licensed under SIL Open Font License 1.1 (see profile/FONT-LICENSE.txt).
 */
export async function buildEmbeddedFontCss(textSample) {
  const uniqueChars = Array.from(new Set(String(textSample || '') + ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-:/->*[]()%')).sort().join('');
  if (subsetCache.has(uniqueChars)) {
    return subsetCache.get(uniqueChars);
  }

  try {
    if (!rawFont400) rawFont400 = fs.readFileSync(FONT_400_PATH);
    if (!rawFont700) rawFont700 = fs.readFileSync(FONT_700_PATH);

    const [sub400, sub700] = await Promise.all([
      subsetFont(rawFont400, uniqueChars, { targetFormat: 'woff2' }),
      subsetFont(rawFont700, uniqueChars, { targetFormat: 'woff2' })
    ]);

    const b64Regular = Buffer.from(sub400).toString('base64');
    const b64Bold = Buffer.from(sub700).toString('base64');

    const css = `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(data:font/woff2;base64,${b64Regular}) format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(data:font/woff2;base64,${b64Bold}) format('woff2');
}`.trim();

    subsetCache.set(uniqueChars, css);
    return css;
  } catch (err) {
    // Graceful fallback to system monospace stack if subsetting fails in constrained environments
    return `/* JetBrains Mono subset unavailable (${err.message}); falling back to monospace stack */`;
  }
}

/**
 * Official-style 24x24 vector icon fallback paths for tools removed from simple-icons v16+ (such as VS Code).
 */
const FALLBACK_ICON_PATHS = {
  visualstudiocode:
    'M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z',
  code:
    'M8.7 16.6L4.1 12l4.6-4.6L7.3 6l-6 6 6 6 1.4-1.4zm6.6 0l4.6-4.6-4.6-4.6L16.7 6l6 6-6 6-1.4-1.4z'
};

// Build slug lookup map from simple-icons once
const iconBySlug = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === 'object' && typeof value.slug === 'string' && typeof value.path === 'string') {
    iconBySlug.set(value.slug.toLowerCase(), value.path);
  }
}

export function getTechIconPath(slug) {
  const normalized = String(slug || '').toLowerCase().trim();
  if (iconBySlug.has(normalized)) {
    return iconBySlug.get(normalized);
  }
  if (FALLBACK_ICON_PATHS[normalized]) {
    return FALLBACK_ICON_PATHS[normalized];
  }
  return FALLBACK_ICON_PATHS.code;
}

/**
 * Clean 5x7 uppercase pixel-art bitmap font for header title rendering.
 * Each glyph is an array of 7 strings of length 5 ('1' = lit pixel, '0' = background grid pixel).
 */
export const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

/**
 * Builds a contribution-style pixel matrix with 1-cell padding around a 5x7 text string.
 * Returns { rows, cols, matrix } where matrix[r][c] is true for glyph pixels, false for background cells.
 */
export function buildPixelTextGrid(text) {
  const upper = String(text || 'DOVIS').toUpperCase();
  const glyphs = Array.from(upper).map((ch) => PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' ']);

  const padX = 2;
  const padY = 1;
  const glyphSpacing = 1;
  const innerCols = glyphs.length * 5 + Math.max(0, glyphs.length - 1) * glyphSpacing;
  const cols = innerCols + padX * 2;
  const rows = 7 + padY * 2;

  const matrix = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));

  glyphs.forEach((glyph, gIdx) => {
    const startCol = padX + gIdx * (5 + glyphSpacing);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          matrix[padY + r][startCol + c] = true;
        }
      }
    }
  });

  return { rows, cols, matrix };
}
