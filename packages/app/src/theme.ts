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
  primarySoft: '#E3F1E9',
} as const;

/** Each part of a workout has its own colour: `strong` carries white text (≥ 5.9:1), `soft` tints the card behind dark text. */
export const phaseColors = {
  warmup: { strong: '#8A5A00', soft: '#FFF4D6' },
  work: { strong: '#1F4D3A', soft: '#E3F1E9' },
  steady: { strong: '#1F4D3A', soft: '#E3F1E9' },
  set: { strong: '#1F4D3A', soft: '#E3F1E9' },
  rest: { strong: '#1D4E89', soft: '#E4EDF8' },
  set_rest: { strong: '#1D4E89', soft: '#E4EDF8' },
  cooldown: { strong: '#5B3B8C', soft: '#EEE7F7' },
  mobility: { strong: '#5B3B8C', soft: '#EEE7F7' },
} as const;

export type Phase = keyof typeof phaseColors;

export const radius = { s: 12, m: 18, pill: 999 } as const;

export const shadow = { card: '0px 2px 10px rgba(17, 17, 17, 0.08)' } as const;

export const spacing = { xs: 4, s: 8, m: 16, l: 24, xl: 32 } as const;

export const type = {
  title: 28,
  heading: 22,
  body: 18,
  small: 15,
  timer: 72,
  ringTimer: 60,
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
