import type { ExerciseCategory, PlanStep, SessionRecord, SessionStep, TimedStepKind } from '@fc/contracts';
import {
  EFFORT_SCALE,
  MET_BY_CATEGORY,
  MET_BY_EXERCISE,
  MET_REST,
  MET_SET_REST,
  MET_WITHOUT_EXERCISE,
  MIN_SET_SEC,
  PLANNED_RANGE,
  SEC_PER_REP,
} from './rules';

export type CategoryOf = (exerciseId: string) => ExerciseCategory | undefined;

/** MET-minutes of each part of a workout; kcal follow from body weight. */
interface Part {
  met: number;
  minutes: number;
}

const kcalOf = (parts: readonly Part[], weightKg: number) => parts.reduce((sum, p) => sum + (p.met * 3.5 * weightKg) / 200 * p.minutes, 0);
const round5 = (kcal: number) => Math.round(kcal / 5) * 5;

function exerciseMet(exerciseId: string, categoryOf: CategoryOf): number | undefined {
  const category = categoryOf(exerciseId);
  return MET_BY_EXERCISE[exerciseId] ?? (category ? MET_BY_CATEGORY[category] : undefined);
}

function timedPart(kind: TimedStepKind, exerciseId: string | undefined, ms: number, categoryOf: CategoryOf): Part {
  const met = kind === 'rest' ? MET_REST : ((exerciseId ? exerciseMet(exerciseId, categoryOf) : undefined) ?? MET_WITHOUT_EXERCISE[kind]);
  return { met, minutes: ms / 60_000 };
}

function setParts(exerciseId: string, reps: number, perSide: boolean, restSec: number, categoryOf: CategoryOf): Part[] {
  const workSec = Math.max(MIN_SET_SEC, reps * SEC_PER_REP * (perSide ? 2 : 1));
  return [
    { met: exerciseMet(exerciseId, categoryOf) ?? MET_BY_CATEGORY.free_weights, minutes: workSec / 60 },
    { met: MET_SET_REST, minutes: restSec / 60 },
  ];
}

const DONE_SHARE: Partial<Record<SessionStep['completion'], number>> = { completed: 1, unconfirmed: 1, partial: 0.5 };

function recordParts(record: SessionRecord, categoryOf: CategoryOf): Part[] {
  return record.steps.flatMap((s) => {
    const share = DONE_SHARE[s.completion] ?? 0;
    if (share === 0) return [];
    if (s.type === 'timed') return [timedPart(s.kind, s.exerciseId, s.durationMs * share, categoryOf)];
    return setParts(s.exerciseId, s.actualReps ?? s.targetRepMin, s.perSide, s.restActualSec ?? s.restTargetSec, categoryOf);
  });
}

function effortScale(effort: number | undefined): number {
  if (effort === undefined) return 1;
  if (effort <= EFFORT_SCALE.easyMax) return EFFORT_SCALE.easy;
  return effort >= EFFORT_SCALE.hardMin ? EFFORT_SCALE.hard : 1;
}

/** Estimated kcal of a recorded session, rounded to 5; skipped parts count as nothing. */
export function sessionKcal(record: SessionRecord, weightKg: number, categoryOf: CategoryOf): number {
  return round5(kcalOf(recordParts(record, categoryOf), weightKg) * effortScale(record.feedback?.effort));
}

/** Range of kcal for a planned workout (all steps done, sets at their upper target). */
export function plannedKcal(steps: readonly PlanStep[], weightKg: number, categoryOf: CategoryOf): { low: number; high: number } {
  const parts = steps.flatMap((s) =>
    s.type === 'timed'
      ? [timedPart(s.kind, s.exerciseId, s.durationMs, categoryOf)]
      : setParts(s.exerciseId, s.targetRepMax, s.perSide, s.restTargetSec, categoryOf),
  );
  const kcal = kcalOf(parts, weightKg);
  return { low: round5(kcal * PLANNED_RANGE.low), high: round5(kcal * PLANNED_RANGE.high) };
}
