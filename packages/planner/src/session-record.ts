import type {
  Feedback,
  PlanStep,
  SessionMode,
  SessionRecord,
  SessionStep,
  SourceDevice,
  TemplateCode,
  Workout,
} from '@fc/contracts';
import { localDateOf, toIsoUtc } from './dates';
import type { StrengthRuntime } from './strength-runtime';
import { progressTimed, type TimedRuntime } from './timed-runtime';

export interface NewSessionInput {
  sessionId: string;
  profileId: string;
  workout: Workout;
  timezone: string;
  sourceDevice: SourceDevice;
  nowUtcMs: number;
  plan?: { id: string; revision: number; date: string };
  versionOf: (exerciseId: string) => number;
}

function toSessionStep(step: PlanStep): SessionStep {
  if (step.type === 'timed') {
    return {
      type: 'timed',
      id: step.id,
      kind: step.kind,
      ...(step.exerciseId ? { exerciseId: step.exerciseId } : {}),
      durationMs: step.durationMs,
      completion: 'pending',
    };
  }
  return {
    type: 'set',
    id: step.id,
    exerciseId: step.exerciseId,
    exerciseVersion: step.exerciseVersion,
    ...(step.equipment ? { equipment: step.equipment } : {}),
    setType: step.setType,
    targetRepMin: step.targetRepMin,
    targetRepMax: step.targetRepMax,
    perSide: step.perSide,
    loadBasis: step.loadBasis,
    restTargetSec: step.restTargetSec,
    completion: 'pending',
    ...(step.suggestedLoadKg !== undefined ? { loadKg: step.suggestedLoadKg } : {}),
  };
}

export function createSessionRecord(input: NewSessionInput): SessionRecord {
  const ids = [...new Set(input.workout.steps.map((s) => s.exerciseId).filter((id): id is string => Boolean(id)))];
  const nowIso = toIsoUtc(input.nowUtcMs);
  const mode: SessionMode = input.workout.mode;
  return {
    schemaVersion: 1,
    sessionId: input.sessionId,
    profileId: input.profileId,
    ...(input.plan ? { planId: input.plan.id, planRevision: input.plan.revision, planDate: input.plan.date } : {}),
    template: input.workout.template as TemplateCode,
    localDate: localDateOf(input.nowUtcMs, input.timezone),
    timezone: input.timezone,
    mode,
    plannedMinutes: input.workout.plannedMinutes,
    exerciseVersionIds: ids.map((id) => `${id}@${input.versionOf(id)}`),
    sourceDevice: input.sourceDevice,
    state: 'ready',
    seq: 0,
    elapsedMs: 0,
    activeMs: 0,
    pausedMs: 0,
    steps: input.workout.steps.map(toSessionStep),
    updatedAtUtc: nowIso,
  };
}

export interface TimedConfirmation {
  /** Number of elapsed work intervals the person confirms as done. Undefined → left unconfirmed. */
  confirmedWorkCount?: number;
}

/**
 * Distinguishes elapsed time from confirmed execution: elapsed work intervals are only "completed"
 * when the person confirms them; unreached steps are "skipped".
 */
export function finalizeTimedSession(
  record: SessionRecord,
  rt: TimedRuntime,
  monoNow: number,
  nowUtcMs: number,
  startedAtUtcMs: number,
  confirmation: TimedConfirmation,
  feedback?: Feedback,
): SessionRecord {
  const p = progressTimed(rt, monoNow);
  const skipped = new Set(rt.skippedSteps);
  let confirmLeft = confirmation.confirmedWorkCount ?? 0;
  let acc = 0;
  const steps = record.steps.map((s, i): SessionStep => {
    if (s.type !== 'timed') return s;
    const start = acc;
    acc += s.durationMs;
    if (skipped.has(i)) return { ...s, completion: 'skipped' };
    if (acc <= p.activeMs) {
      if (s.kind !== 'work') return { ...s, completion: 'completed' };
      if (confirmLeft > 0) {
        confirmLeft--;
        return { ...s, completion: 'completed' };
      }
      return { ...s, completion: 'unconfirmed' };
    }
    if (start < p.activeMs) return { ...s, completion: 'partial' };
    return { ...s, completion: 'skipped' };
  });
  const work = steps.filter((s) => s.type === 'timed' && s.kind === 'work');
  return {
    ...record,
    state: rt.state === 'completed' ? 'completed' : 'stopped',
    seq: rt.seq,
    startedAtUtc: toIsoUtc(startedAtUtcMs),
    endedAtUtc: toIsoUtc(nowUtcMs),
    elapsedMs: p.elapsedMs,
    activeMs: p.activeMs,
    pausedMs: p.pausedMs,
    steps,
    ...(feedback
      ? {
          feedback: {
            ...feedback,
            totalWorkIntervals: work.length,
            confirmedWorkIntervals: work.filter((s) => s.completion === 'completed').length,
          },
        }
      : {}),
    updatedAtUtc: toIsoUtc(nowUtcMs),
  };
}

export function finalizeStrengthSession(
  record: SessionRecord,
  rt: StrengthRuntime,
  elapsed: { elapsedMs: number; pausedMs: number },
  nowUtcMs: number,
  startedAtUtcMs: number,
  extraSetSteps: readonly SessionStep[],
  feedback?: Feedback,
): SessionRecord {
  const allSteps = [...record.steps];
  for (const extra of extraSetSteps) {
    const at = allSteps.findIndex((s) => s.id === rt.setIds[rt.setIds.indexOf(extra.id) - 1]);
    allSteps.splice(at + 1, 0, extra);
  }
  const steps = allSteps.map((s): SessionStep => {
    if (s.type === 'timed') {
      const reached = s.kind === 'cooldown' ? rt.state === 'completed' : Object.keys(rt.results).length > 0;
      return { ...s, completion: reached ? 'completed' : 'skipped' };
    }
    const r = rt.results[s.id];
    if (!r) return { ...s, completion: 'skipped' };
    return {
      ...s,
      completion: r.completion,
      ...(r.actualReps !== undefined ? { actualReps: r.actualReps } : {}),
      ...(r.loadKg !== undefined ? { loadKg: r.loadKg } : {}),
      ...(r.repsInReserve !== undefined ? { repsInReserve: r.repsInReserve } : {}),
      ...(r.technique ? { technique: r.technique } : {}),
      ...(r.restActualSec !== undefined ? { restActualSec: r.restActualSec } : {}),
    };
  });
  return {
    ...record,
    state: rt.state === 'completed' ? 'completed' : 'stopped',
    seq: rt.seq,
    startedAtUtc: toIsoUtc(startedAtUtcMs),
    endedAtUtc: toIsoUtc(nowUtcMs),
    elapsedMs: elapsed.elapsedMs,
    activeMs: Math.max(0, elapsed.elapsedMs - elapsed.pausedMs),
    pausedMs: elapsed.pausedMs,
    steps,
    ...(feedback ? { feedback } : {}),
    updatedAtUtc: toIsoUtc(nowUtcMs),
  };
}

export interface SetCorrection {
  actualReps: number;
  loadKg?: number;
}

/** Totals of the completed working sets – the report a set correction must change. */
export function strengthReport(record: SessionRecord): { reps: number; volumeKg: number } {
  let reps = 0;
  let volumeKg = 0;
  for (const s of record.steps) {
    if (s.type !== 'set' || s.setType !== 'working' || s.completion !== 'completed' || s.actualReps === undefined) continue;
    reps += s.actualReps;
    volumeKg += s.actualReps * (s.loadKg ?? 0);
  }
  return { reps, volumeKg: Math.round(volumeKg * 10) / 10 };
}

const validCorrection = (fix: SetCorrection) =>
  Number.isInteger(fix.actualReps) &&
  fix.actualReps >= 0 &&
  fix.actualReps <= 200 &&
  (fix.loadKg === undefined || (fix.loadKg >= 0 && fix.loadKg <= 500));

/**
 * Corrects reps/load of a completed set in a saved session, only on the day it was done.
 * The session keeps its id; undefined means the correction is not allowed.
 */
export function editSavedSet(record: SessionRecord, setId: string, fix: SetCorrection, today: string, nowUtcMs: number): SessionRecord | undefined {
  if (record.localDate !== today || !validCorrection(fix)) return undefined;
  const target = record.steps.find((s) => s.id === setId);
  if (target?.type !== 'set' || target.completion !== 'completed') return undefined;
  const steps = record.steps.map((s): SessionStep =>
    s.id === setId && s.type === 'set' ? { ...s, actualReps: fix.actualReps, ...(fix.loadKg !== undefined ? { loadKg: fix.loadKg } : {}) } : s,
  );
  return { ...record, steps, updatedAtUtc: toIsoUtc(nowUtcMs) };
}
