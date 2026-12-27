import { EXERCISES } from '@fc/content';
import { describe, expect, it } from 'vitest';
import { getPose } from './poses';
import { CANVAS, renderFigure } from './render';
import { toSvgString } from './svg';

describe('parametric exercise figures', () => {
  it('every catalog card references existing poses', () => {
    for (const e of EXERCISES) {
      expect(getPose(e.media.from), `${e.id} from`).toBeDefined();
      expect(getPose(e.media.to), `${e.id} to`).toBeDefined();
    }
  });

  it('every frame stays inside the canvas and produces valid SVG', () => {
    for (const e of EXERCISES) {
      for (const k of [0, 0.5, 1]) {
        const prims = renderFigure(e.media, k);
        for (const p of prims) {
          const xs = p.kind === 'line' ? [p.x1, p.x2] : p.kind === 'circle' ? [p.cx - p.r, p.cx + p.r] : [p.x, p.x + p.w];
          const ys = p.kind === 'line' ? [p.y1, p.y2] : p.kind === 'circle' ? [p.cy - p.r, p.cy + p.r] : [p.y, p.y + p.h];
          for (const v of [...xs, ...ys]) {
            expect(Number.isFinite(v)).toBe(true);
            expect(v, `${e.id} @${k} ${p.kind}/${p.role}`).toBeGreaterThanOrEqual(-2);
            expect(v, `${e.id} @${k} ${p.kind}/${p.role}`).toBeLessThanOrEqual(CANVAS + 2);
          }
        }
        expect(toSvgString(prims)).not.toContain('NaN');
      }
    }
  });
});
