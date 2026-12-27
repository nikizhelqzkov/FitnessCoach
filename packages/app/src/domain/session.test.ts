import type { TimedStep } from '@fc/contracts';
import { createTranslator } from '@fc/i18n';
import { describe, expect, it } from 'vitest';
import { cuePhrase, elapsedWorkCount, formatClock } from './session';

const t = createTranslator('bg');
const names: Record<string, string> = { 'bw.march': 'Тих марш', 'bw.wall_pushup': 'Лицева опора на стена' };
const nameOf = (id: string) => names[id] ?? id;

describe('session helpers', () => {
  it('speaks calm and military commands with the next exercise', () => {
    const work: TimedStep = { type: 'timed', id: 'a', kind: 'work', exerciseId: 'bw.march', durationMs: 20_000 };
    const rest: TimedStep = { type: 'timed', id: 'b', kind: 'rest', nextExerciseId: 'bw.wall_pushup', durationMs: 40_000 };
    expect(cuePhrase(work, 'calm', t, nameOf)).toBe('Тих марш. Започни.');
    expect(cuePhrase(work, 'military', t, nameOf)).toBe('Тих марш! Старт!');
    expect(cuePhrase(rest, 'calm', t, nameOf)).toBe('Почивка. Следва Лицева опора на стена.');
    expect(cuePhrase(undefined, 'military', t, nameOf)).toBe('Край! Отлична работа!');
  });

  it('formats the countdown and counts elapsed work intervals', () => {
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(5_000)).toBe('0:05');
    const steps: TimedStep[] = [
      { type: 'timed', id: 'a', kind: 'work', durationMs: 20_000 },
      { type: 'timed', id: 'b', kind: 'rest', durationMs: 40_000 },
      { type: 'timed', id: 'c', kind: 'work', durationMs: 20_000 },
    ];
    expect(elapsedWorkCount(steps, 70_000)).toBe(1);
    expect(elapsedWorkCount(steps, 80_000)).toBe(2);
  });
});
