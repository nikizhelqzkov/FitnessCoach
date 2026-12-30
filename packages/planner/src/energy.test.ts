import type { ExerciseCategory, SessionRecord, SetSessionStep, TimedSessionStep } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { plannedKcal, sessionKcal } from './energy';

const CATEGORIES: Record<string, ExerciseCategory> = { 'c.brisk_walk': 'cardio', 'bw.squat': 'bodyweight', 'fw.goblet': 'free_weights', 'wu.march': 'warmup' };
const categoryOf = (id: string) => CATEGORIES[id];

const timed = (kind: TimedSessionStep['kind'], durationMs: number, exerciseId?: string, completion: TimedSessionStep['completion'] = 'completed'): TimedSessionStep => ({
  type: 'timed',
  id: `${kind}-${durationMs}-${exerciseId ?? ''}`,
  kind,
  durationMs,
  completion,
  ...(exerciseId ? { exerciseId } : {}),
});

const set = (reps: number | undefined, completion: SetSessionStep['completion'] = 'completed'): SetSessionStep => ({
  type: 'set',
  id: `s-${reps}`,
  exerciseId: 'fw.goblet',
  exerciseVersion: 1,
  setType: 'working',
  targetRepMin: 8,
  targetRepMax: 12,
  perSide: false,
  loadBasis: 'per_dumbbell',
  restTargetSec: 60,
  completion,
  ...(reps !== undefined ? { actualReps: reps, restActualSec: 60 } : {}),
});

function record(steps: SessionRecord['steps'], effort?: number): SessionRecord {
  return {
    schemaVersion: 1,
    sessionId: '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b',
    profileId: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
    localDate: '2027-01-04',
    timezone: 'Europe/Sofia',
    mode: 'intervals',
    plannedMinutes: 30,
    exerciseVersionIds: [],
    sourceDevice: 'phone',
    state: 'completed',
    seq: 1,
    elapsedMs: 0,
    activeMs: 0,
    pausedMs: 0,
    steps,
    ...(effort !== undefined ? { feedback: { effort, technique: 'good', discomfort: 'none' } } : {}),
    updatedAtUtc: '2027-01-04T09:00:00.000Z',
  };
}

describe('energy estimate (MET × 3.5 × kg / 200 per minute)', () => {
  it('30 min of brisk walking at 80 kg is about 180 kcal', () => {
    expect(sessionKcal(record([timed('steady', 30 * 60_000, 'c.brisk_walk')]), 80, categoryOf)).toBe(180);
  });

  it('rest counts as standing, skipped steps count as nothing, a partial step as half', () => {
    const work = timed('work', 10 * 60_000, 'bw.squat');
    const rest = timed('rest', 10 * 60_000);
    const base = sessionKcal(record([work, rest]), 70, categoryOf);
    // 3.8 MET × 10 min + 1.3 MET × 10 min at 70 kg = 46.55 + 15.93 kcal
    expect(base).toBe(60);
    expect(sessionKcal(record([work, rest, timed('work', 10 * 60_000, 'bw.squat', 'skipped')]), 70, categoryOf)).toBe(base);
    expect(sessionKcal(record([timed('work', 20 * 60_000, 'bw.squat', 'partial')]), 70, categoryOf)).toBe(45);
  });

  it('a strength set is work time from its reps plus the rest after it; skipped sets add nothing', () => {
    // 10 reps × 4 s at 3.5 MET + 60 s rest at 1.5 MET, 70 kg ≈ 4.7 kcal per set → 3 sets ≈ 14 kcal
    expect(sessionKcal(record([set(10), set(10), set(10), set(undefined, 'skipped')]), 70, categoryOf)).toBe(15);
  });

  it('an easy or a hard session scales the estimate', () => {
    const steps = [timed('steady', 30 * 60_000, 'c.brisk_walk')];
    expect(sessionKcal(record(steps, 3), 80, categoryOf)).toBe(155);
    expect(sessionKcal(record(steps, 5), 80, categoryOf)).toBe(180);
    expect(sessionKcal(record(steps, 9), 80, categoryOf)).toBe(210);
  });

  it('a warm-up without a known exercise uses a light default; a planned workout gives a ±20 % range', () => {
    // 2.5 MET × 5 min at 80 kg = 17.5 kcal, rounded to 5
    expect(sessionKcal(record([timed('warmup', 5 * 60_000)]), 80, categoryOf)).toBe(20);
    expect(plannedKcal([timed('steady', 30 * 60_000, 'c.brisk_walk')], 80, categoryOf)).toEqual({ low: 145, high: 215 });
  });
});
