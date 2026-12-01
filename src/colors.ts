import type { SnakeTheme } from './types.ts';

const GAME_BASE_HUES = [148, 198, 272, 36, 338, 218, 92, 14] as const;
const SLOT_HUE_OFFSETS = [0, 90, 180, 270] as const;
const SCORE_HUE_STEP = 37;

const HUE_NAMES: readonly { readonly maxHue: number; readonly name: string }[] = [
  { maxHue: 18, name: 'Coral' },
  { maxHue: 45, name: 'Amber' },
  { maxHue: 68, name: 'Gold' },
  { maxHue: 105, name: 'Lime' },
  { maxHue: 155, name: 'Emerald' },
  { maxHue: 182, name: 'Teal' },
  { maxHue: 205, name: 'Cyan' },
  { maxHue: 235, name: 'Azure' },
  { maxHue: 262, name: 'Indigo' },
  { maxHue: 295, name: 'Violet' },
  { maxHue: 325, name: 'Magenta' },
  { maxHue: 348, name: 'Rose' },
  { maxHue: 360, name: 'Coral' },
];

function normalizeHue(hue: number): number {
  return ((Math.round(hue) % 360) + 360) % 360;
}

export function getHueName(hue: number): string {
  const normalized = normalizeHue(hue);
  const entry = HUE_NAMES.find((item) => normalized <= item.maxHue);
  return entry ? entry.name : 'Emerald';
}

/**
 * Computes a distinct snake color theme based on game number, score, and player slotIndex.
 * Every snake slot gets a 90-degree separated hue, every new game rotates base hues,
 * and every score shifts the active hue.
 */
export function getSnakeTheme(
  gameNumber: number,
  score: number,
  slotIndex = 0,
): SnakeTheme {
  const safeGameIndex = Math.max(0, Math.floor(gameNumber) - 1);
  const safeSlot = Math.max(0, Math.floor(slotIndex));
  const baseHue = GAME_BASE_HUES[safeGameIndex % GAME_BASE_HUES.length];
  const slotOffset =
    SLOT_HUE_OFFSETS[safeSlot % SLOT_HUE_OFFSETS.length] +
    Math.floor(safeSlot / SLOT_HUE_OFFSETS.length) * 45;
  const headHue = normalizeHue(baseHue + slotOffset + Math.max(0, score) * SCORE_HUE_STEP);
  const tailHue = normalizeHue(headHue + 28);

  return {
    name: getHueName(headHue),
    headHue,
    headColor: `hsl(${headHue} 88% 58%)`,
    bodyStartColor: `hsl(${headHue} 82% 50%)`,
    bodyEndColor: `hsl(${tailHue} 76% 36%)`,
    glowColor: `hsla(${headHue}, 90%, 60%, 0.42)`,
    eyeColor: '#0b1020',
  };
}

/**
 * Interpolates a smooth segment fill color from head to tail.
 */
export function getSegmentColor(theme: SnakeTheme, index: number, totalLength: number): string {
  if (index === 0) {
    return theme.headColor;
  }

  const ratio = totalLength <= 1 ? 0 : index / (totalLength - 1);
  const hue = normalizeHue(theme.headHue + ratio * 28);
  const saturation = Math.round(82 - ratio * 10);
  const lightness = Math.round(51 - ratio * 15);
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}
