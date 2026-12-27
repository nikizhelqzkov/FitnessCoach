import type { Primitive, PrimitiveRole } from './render';
import { CANVAS } from './render';

export interface FigurePalette {
  near: string;
  far: string;
  head: string;
  prop: string;
  floor: string;
  cable: string;
}

export const PRINT_PALETTE: FigurePalette = {
  near: '#111111',
  far: '#8a8a8a',
  head: '#111111',
  prop: '#555555',
  floor: '#999999',
  cable: '#555555',
};

const r1 = (n: number) => Math.round(n * 10) / 10;

function colorFor(role: PrimitiveRole, palette: FigurePalette): string {
  return palette[role];
}

/** Serialises primitives into a standalone SVG string (used by PDF and the web client). */
export function toSvgString(primitives: readonly Primitive[], palette: FigurePalette = PRINT_PALETTE, sizePx = 160): string {
  const parts = primitives.map((p) => {
    const c = colorFor(p.role, palette);
    switch (p.kind) {
      case 'line':
        return `<line x1="${r1(p.x1)}" y1="${r1(p.y1)}" x2="${r1(p.x2)}" y2="${r1(p.y2)}" stroke="${c}" stroke-width="${p.width}" stroke-linecap="round"/>`;
      case 'circle':
        return p.filled
          ? `<circle cx="${r1(p.cx)}" cy="${r1(p.cy)}" r="${p.r}" fill="${c}"/>`
          : `<circle cx="${r1(p.cx)}" cy="${r1(p.cy)}" r="${p.r}" fill="none" stroke="${c}" stroke-width="3"/>`;
      case 'rect':
        return `<rect x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}" fill="none" stroke="${c}" stroke-width="3"/>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" width="${sizePx}" height="${sizePx}" role="img">${parts.join('')}</svg>`;
}
