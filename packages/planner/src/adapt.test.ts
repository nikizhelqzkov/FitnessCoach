import type { ProgressionState, SetSessionStep } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import { describe, expect, it } from 'vitest';
import {
  decideIntervalAdaptation,
  decideLoadProgression,
  harderVariantChecker,
  type ExercisePerformance,
  type IntervalSessionSummary,
} from './adapt';

const P: ProgressionState = { workSec: 20, levels: { push: 1, pull: 1, squat: 1, hinge: 1, core: 1, conditioning: 1 } };
const harder = harderVariantChecker(CATALOG.exercises);

const easy = (date: string, over: Partial<IntervalSessionSummary> = {}): IntervalSessionSummary => ({
  localDate: date,
  template: 'A',
  plannedMinutes: 15,
  workSec: 20,
  workTotal: 10,
  workConfirmed: 10,
  state: 'completed',
  feedback: { effort: 4, technique: 'good', discomfort: 'none' },
  ...over,
});

describe('interval adaptation rules', () => {
  it('two comparable easy clean sessions → exactly one proposed change, with confirmation', () => {
    const d = decideIntervalAdaptation({ history: [easy('2027-01-04'), easy('2027-01-06')], progression: P, today: '2027-01-07', hasHarderVariant: harder });
    expect(d.action).toBe('propose_progression');
    expect(d.requiresConfirmation).toBe(true);
    expect(d.change).toEqual({ kind: 'work_rest', fromWorkSec: 20, toWorkSec: 25 });
    expect(d.next.levels).toEqual(P.levels);
  });

  it('pain wins over a very easy rating', () => {
    const last = easy('2027-01-06', { feedback: { effort: 2, technique: 'good', discomfort: 'pain' } });
    const d = decideIntervalAdaptation({ history: [easy('2027-01-04'), last], progression: P, today: '2027-01-07', hasHarderVariant: harder });
    expect(d.action).toBe('stop');
    expect(d.next).toEqual(P);
  });

  it('hard session steps back one notch', () => {
    const d = decideIntervalAdaptation({
      history: [easy('2027-01-06', { feedback: { effort: 9, technique: 'good', discomfort: 'none' } })],
      progression: { ...P, workSec: 25 },
      today: '2027-01-07',
      hasHarderVariant: harder,
    });
    expect(d.action).toBe('step_back');
    expect(d.next.workSec).toBe(20);
  });

  it('phone-call interruption keeps the level', () => {
    const d = decideIntervalAdaptation({
      history: [easy('2027-01-06', { feedback: { effort: 9, technique: 'good', discomfort: 'none', stopReason: 'interruption' } })],
      progression: P,
      today: '2027-01-07',
      hasHarderVariant: harder,
    });
    expect(d.action).toBe('keep');
  });

  it('missing feedback or unconfirmed intervals never progress', () => {
    const noFb = decideIntervalAdaptation({ history: [easy('2027-01-04'), { ...easy('2027-01-06'), feedback: undefined }], progression: P, today: '2027-01-07', hasHarderVariant: harder });
    expect(noFb.action).toBe('keep');
    const unconfirmed = decideIntervalAdaptation({ history: [easy('2027-01-04'), easy('2027-01-06', { workConfirmed: 0 })], progression: P, today: '2027-01-07', hasHarderVariant: harder });
    expect(unconfirmed.action).toBe('keep');
  });

  it('pause of 7+ days proposes an easy return instead of catching up', () => {
    const d = decideIntervalAdaptation({ history: [easy('2027-01-04')], progression: { ...P, workSec: 30 }, today: '2027-01-12', hasHarderVariant: harder });
    expect(d.action).toBe('easy_return');
    expect(d.next.workSec).toBe(25);
  });

  it('gym intervals never add load automatically', () => {
    const d = decideIntervalAdaptation({
      history: [easy('2027-01-04', { template: 'G' }), easy('2027-01-06', { template: 'G' })],
      progression: P,
      today: '2027-01-07',
      hasHarderVariant: harder,
    });
    expect(d.action).toBe('keep');
  });
});

const set = (reps: number, over: Partial<SetSessionStep> = {}): SetSessionStep => ({
  type: 'set',
  id: `s${Math.random()}`,
  exerciseId: 'fw.goblet_squat',
  exerciseVersion: 1,
  equipment: 'dumbbells',
  setType: 'working',
  targetRepMin: 8,
  targetRepMax: 12,
  perSide: false,
  loadBasis: 'total',
  restTargetSec: 90,
  completion: 'completed',
  actualReps: reps,
  loadKg: 10,
  repsInReserve: 3,
  technique: 'good',
  ...over,
});

const perf = (date: string, sets: SetSessionStep[], over: Partial<ExercisePerformance> = {}): ExercisePerformance => ({
  localDate: date,
  exerciseId: 'fw.goblet_squat',
  equipment: 'dumbbells',
  loadKg: 10,
  workingSets: sets,
  discomfort: 'none',
  effort: 6,
  ...over,
});

describe('strength load progression', () => {
  it('proposes the smallest available step after two clean top-of-range performances', () => {
    const d = decideLoadProgression({
      performances: [perf('2027-01-04', [set(12), set(12)]), perf('2027-01-07', [set(12), set(12)])],
      availableLoads: [8, 10, 11, 12, 14],
    });
    expect(d.action).toBe('propose_load_increase');
    expect(d.change).toEqual({ kind: 'load', exerciseId: 'fw.goblet_squat', fromKg: 10, toKg: 11 });
    expect(d.requiresConfirmation).toBe(true);
  });

  it('keeps the load when the step is too large, steps are unknown or RIR is missing', () => {
    const good = [perf('2027-01-04', [set(12), set(12)]), perf('2027-01-07', [set(12), set(12)])];
    expect(decideLoadProgression({ performances: good, availableLoads: [10, 16] }).reasonCode).toBe('step_too_large');
    expect(decideLoadProgression({ performances: good }).reasonCode).toBe('missing_load_steps');
    const noRir = [good[0]!, perf('2027-01-07', [set(12, { repsInReserve: undefined }), set(12)])];
    expect(decideLoadProgression({ performances: noRir, availableLoads: [11] }).action).toBe('keep');
  });

  it('missed reps or pain never increase', () => {
    const missed = [perf('2027-01-04', [set(12), set(12)]), perf('2027-01-07', [set(6), set(12)])];
    expect(decideLoadProgression({ performances: missed, availableLoads: [11] }).action).toBe('reduce');
    const pain = [perf('2027-01-04', [set(12), set(12)]), perf('2027-01-07', [set(12), set(12)], { discomfort: 'pain' })];
    expect(decideLoadProgression({ performances: pain, availableLoads: [11] }).action).toBe('stop');
  });

  it('does not compare different equipment', () => {
    const d = decideLoadProgression({
      performances: [perf('2027-01-04', [set(12), set(12)], { equipment: 'kettlebell' }), perf('2027-01-07', [set(12), set(12)])],
      availableLoads: [11],
    });
    expect(d.action).toBe('keep');
  });
});
