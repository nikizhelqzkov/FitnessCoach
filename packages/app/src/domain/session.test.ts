import type { TimedStep } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { createTranslator } from '@fc/i18n';
import { describe, expect, it } from 'vitest';
import { cuePhrase, elapsedWorkCount, exerciseGuide, formatClock } from './session';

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

  it('reads the description and both cues once: in the rest before the exercise, otherwise at its start', () => {
    const card = getExercise('bw.wall_pushup');
    if (!card) throw new Error('card');
    const guide = exerciseGuide(card, 'bg');
    expect(guide).toContain(card.description.bg.trim().replace(/\.$/, ''));
    expect(guide).toContain(card.cues[1].bg.replace(/\.$/, ''));
    expect(guide.split(' ').length).toBeGreaterThan(8);
    const describe = (id: string) => (id === card.id ? guide : '');
    const rest: TimedStep = { type: 'timed', id: 'b', kind: 'rest', nextExerciseId: card.id, durationMs: 40_000 };
    const work: TimedStep = { type: 'timed', id: 'c', kind: 'work', exerciseId: card.id, durationMs: 30_000 };
    const warmup: TimedStep = { type: 'timed', id: 'w', kind: 'warmup', exerciseId: card.id, durationMs: 60_000 };
    expect(cuePhrase(rest, 'calm', t, nameOf, describe)).toBe(`Почивка. Следва Лицева опора на стена. ${guide}`);
    expect(cuePhrase(work, 'calm', t, nameOf, describe, rest)).toBe('Лицева опора на стена. Започни.');
    expect(cuePhrase(work, 'calm', t, nameOf, describe)).toBe(`Лицева опора на стена. Започни. ${guide}`);
    expect(cuePhrase(warmup, 'calm', t, nameOf, describe)).toContain(guide);
    expect(cuePhrase(work, 'calm', t, nameOf)).toBe('Лицева опора на стена. Започни.');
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
