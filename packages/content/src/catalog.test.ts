import { Catalog, ExerciseCard } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { CATALOG, EXERCISES } from './index';

describe('exercise catalog', () => {
  it('validates against the contract', () => {
    expect(() => Catalog.parse(CATALOG)).not.toThrow();
    for (const e of EXERCISES) expect(() => ExerciseCard.parse(e), e.id).not.toThrow();
  });

  it('has 54 main cards split 18/8/12/12/4 as specified', () => {
    const main = EXERCISES.filter((e) => e.kind === 'main');
    const count = (c: string) => main.filter((e) => e.category === c).length;
    expect(main).toHaveLength(54);
    expect([count('bodyweight'), count('bar_bands'), count('free_weights'), count('machines'), count('cardio')]).toEqual([
      18, 8, 12, 12, 4,
    ]);
  });

  it('has unique ids and valid easier/harder references', () => {
    const ids = new Set(EXERCISES.map((e) => e.id));
    expect(ids.size).toBe(EXERCISES.length);
    for (const e of EXERCISES) {
      if (e.easierId) expect(ids.has(e.easierId), `${e.id} easier`).toBe(true);
      if (e.harderId) expect(ids.has(e.harderId), `${e.id} harder`).toBe(true);
    }
  });

  it('card texts and illustrations are approved by the trainer (owner, 2026-12-28)', () => {
    expect(EXERCISES.every((e) => e.reviewStatus === 'reviewed')).toBe(true);
  });

  it('floor-only positions are tagged as floor', () => {
    for (const e of EXERCISES) {
      if (e.tags.some((t) => t === 'kneeling' || t === 'lying_front')) expect(e.tags, e.id).toContain('floor');
    }
  });
});
