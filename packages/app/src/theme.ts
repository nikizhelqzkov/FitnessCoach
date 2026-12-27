import type { FigurePalette } from '@fc/figure';

/** High-contrast palette (WCAG AA ≥ 4.5:1 for text on background). */
export const colors = {
  background: '#F7F7F4',
  surface: '#FFFFFF',
  text: '#111111',
  textMuted: '#4A4A4A',
  primary: '#1F4D3A',
  onPrimary: '#FFFFFF',
  accent: '#8A5A00',
  danger: '#A4161A',
  border: '#C9C9C2',
  warningBg: '#FFF4D6',
} as const;

export const spacing = { xs: 4, s: 8, m: 16, l: 24, xl: 32 } as const;

export const type = {
  title: 28,
  heading: 22,
  body: 18,
  small: 15,
  timer: 72,
} as const;

/** Buttons and touch targets are at least 48 dp. */
export const touch = { minHeight: 52 } as const;

export const figurePalette: FigurePalette = {
  near: colors.text,
  far: '#7A7A7A',
  head: colors.text,
  prop: '#6B6B6B',
  floor: '#9A9A9A',
  cable: colors.accent,
};
