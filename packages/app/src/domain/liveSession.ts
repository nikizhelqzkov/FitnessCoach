import {
  ACTIVE_CHECKPOINT_ID,
  TERMINAL_STATES,
  type CheckpointPhase,
  type Feedback,
  type Readiness,
  type SessionCheckpoint,
  type SessionRecord,
  type SetStep,
  type TimedStep,
  type Workout,
} from '@fc/contracts';
import {
  createSessionRecord,
  createStrengthRuntime,
  createTimedRuntime,
  finalizeStrengthSession,
  finalizeTimedSession,
  localDateOf,
  monoShift,
  progressTimed,
  reanchorStrength,
  reanchorTimed,
  reduceStrength,
  reduceTimed,
  strengthElapsed,
  toIsoUtc,
  type ClockAnchor,
  type StrengthRuntime,
  type TimedRuntime,
} from '@fc/planner';
import { getExercise } from '@fc/content';
import { elapsedWorkCount, timedSteps } from './session';

/** Everything an unfinished session needs to continue or be saved – kept in memory and mirrored to a checkpoint. */
export interface LiveSession {
  sessionId: string;
  startedUtcMs: number;
  startedMono: number;
  endedMono?: number;
  /** Pauses of a strength session's warm-up/cool-down that already ended. */
  auxPausedMs: number;
  alarming: boolean;
  timed?: { runtime: TimedRuntime; steps: TimedStep[] };
  strength?: { runtime: StrengthRuntime; sets: SetStep[] };
}

export interface SessionContext {
  profileId: string;
  timezone: string;
  workout: Workout;
  planDate?: string;
  readiness?: Readiness;
}

export function startLive(sessionId: string, now: ClockAnchor): LiveSession {
  return { sessionId, startedUtcMs: now.utcMs, startedMono: now.mono, auxPausedMs: 0, alarming: false };
}

type PlanRef = { id: string; revision: number };

/** Builds the session record skeleton; the session id and start time never change, even after a restore. */
export function recordBase(live: LiveSession, ctx: SessionContext, plan: PlanRef | undefined): (w: Workout) => SessionRecord {
  return (w) => ({
    ...createSessionRecord({
      sessionId: live.sessionId,
      profileId: ctx.profileId,
      workout: w,
      timezone: ctx.timezone,
      sourceDevice: 'phone',
      nowUtcMs: live.startedUtcMs,
      ...(plan && ctx.planDate ? { plan: { id: plan.id, revision: plan.revision, date: ctx.planDate } } : {}),
      versionOf: (id) => getExercise(id)?.version ?? 1,
    }),
    ...(ctx.readiness ? { readiness: ctx.readiness } : {}),
  });
}

export function toCheckpoint(live: LiveSession, ctx: SessionContext, phase: CheckpointPhase, now: ClockAnchor): SessionCheckpoint {
  return {
    schemaVersion: 1,
    id: ACTIVE_CHECKPOINT_ID,
    profileId: ctx.profileId,
    sessionId: live.sessionId,
    localDate: localDateOf(live.startedUtcMs, ctx.timezone),
    ...(ctx.planDate ? { planDate: ctx.planDate } : {}),
    workout: ctx.workout,
    ...(ctx.readiness ? { readiness: ctx.readiness } : {}),
    phase,
    startedAtUtc: toIsoUtc(live.startedUtcMs),
    startedMono: live.startedMono,
    ...(live.endedMono === undefined ? {} : { endedMono: live.endedMono }),
    auxPausedMs: live.auxPausedMs,
    alarming: live.alarming,
    ...(live.timed ? { timed: { runtime: live.timed.runtime, steps: live.timed.steps } } : {}),
    ...(live.strength ? { strength: { runtime: live.strength.runtime, sets: live.strength.sets } } : {}),
    savedMono: now.mono,
    updatedAtUtc: toIsoUtc(now.utcMs),
  };
}

export interface RestoredSession {
  live: LiveSession;
  phase: CheckpointPhase;
  workout: Workout;
  planDate?: string;
  readiness?: Readiness;
}

/** Continues on the current clock: the time the app was not running becomes a pause. */
export function restoreLive(cp: SessionCheckpoint, now: ClockAnchor): RestoredSession {
  const saved: ClockAnchor = { mono: cp.savedMono, utcMs: Date.parse(cp.updatedAtUtc) };
  const d = monoShift(saved, now);
  const live: LiveSession = {
    sessionId: cp.sessionId,
    startedUtcMs: Date.parse(cp.startedAtUtc),
    startedMono: cp.startedMono + d,
    ...(cp.endedMono === undefined ? {} : { endedMono: cp.endedMono + d }),
    auxPausedMs: cp.auxPausedMs,
    alarming: cp.alarming,
    ...(cp.timed ? { timed: { runtime: reanchorTimed(cp.timed.runtime, saved, now), steps: cp.timed.steps } } : {}),
    ...(cp.strength ? { strength: { runtime: reanchorStrength(cp.strength.runtime, saved, now), sets: cp.strength.sets } } : {}),
  };
  return {
    live,
    phase: cp.phase,
    workout: cp.workout,
    ...(cp.planDate ? { planDate: cp.planDate } : {}),
    ...(cp.readiness ? { readiness: cp.readiness } : {}),
  };
}

const isTerminal = (state: TimedRuntime['state']) => TERMINAL_STATES.includes(state);

/** What the feedback form needs to know about a session that has just ended. */
export function endSummary(live: LiveSession, workout: Workout, mono: number): { stopped: boolean; workElapsed: number } {
  if (workout.mode === 'strength') return { stopped: live.strength?.runtime.state !== 'completed', workElapsed: 0 };
  const rt = live.timed?.runtime;
  if (!rt || !live.timed) return { stopped: true, workElapsed: 0 };
  return { stopped: rt.state !== 'completed', workElapsed: elapsedWorkCount(live.timed.steps, progressTimed(rt, mono).activeMs) };
}

function finishTimed(live: LiveSession, workout: Workout, base: (w: Workout) => SessionRecord, now: ClockAnchor, confirmedWork?: number, feedback?: Feedback) {
  const steps = live.timed?.steps ?? timedSteps(workout);
  const initial = live.timed?.runtime ?? createTimedRuntime(steps.map((s) => s.durationMs));
  const rt = isTerminal(initial.state) ? initial : reduceTimed(initial, { type: 'stop', at: now.mono });
  const confirmation = confirmedWork === undefined ? {} : { confirmedWorkCount: confirmedWork };
  return finalizeTimedSession(base({ ...workout, steps }), rt, now.mono, now.utcMs, live.startedUtcMs, confirmation, feedback);
}

function finishStrength(live: LiveSession, workout: Workout, base: (w: Workout) => SessionRecord, now: ClockAnchor, feedback?: Feedback) {
  const record = base(workout);
  const setIds = workout.steps.filter((s) => s.type === 'set').map((s) => s.id);
  const initial = live.strength?.runtime ?? createStrengthRuntime(setIds);
  const rt = isTerminal(initial.state) ? initial : reduceStrength(initial, { type: 'stop', at: now.mono });
  const extra = (live.strength?.sets ?? []).filter((s) => !record.steps.some((r) => r.id === s.id));
  const extraSteps = base({ ...workout, steps: extra }).steps;
  const end = live.endedMono ?? now.mono;
  const elapsedMs = Math.max(0, end - live.startedMono);
  const openAux = live.timed ? progressTimed(live.timed.runtime, end).pausedMs : 0;
  const pausedMs = Math.min(elapsedMs, strengthElapsed(rt, end).pausedMs + live.auxPausedMs + openAux);
  return finalizeStrengthSession(record, rt, { elapsedMs, pausedMs }, now.utcMs, live.startedUtcMs, extraSteps, feedback);
}

/**
 * The record of a finished or abandoned session. Anything still running is stopped now; elapsed work
 * intervals stay unconfirmed unless the person confirms them.
 */
export function finishLive(args: {
  live: LiveSession;
  workout: Workout;
  base: (w: Workout) => SessionRecord;
  now: ClockAnchor;
  confirmedWork?: number;
  feedback?: Feedback;
}): SessionRecord {
  const { live, workout, base, now } = args;
  return workout.mode === 'strength'
    ? finishStrength(live, workout, base, now, args.feedback)
    : finishTimed(live, workout, base, now, args.confirmedWork, args.feedback);
}

/** "Приключи и запиши": a stopped record with exactly what was done before the app was closed. */
export function recordFromCheckpoint(cp: SessionCheckpoint, timezone: string, plan: PlanRef | undefined, now: ClockAnchor): SessionRecord {
  const restored = restoreLive(cp, now);
  const ctx: SessionContext = {
    profileId: cp.profileId,
    timezone,
    workout: restored.workout,
    ...(restored.planDate ? { planDate: restored.planDate } : {}),
    ...(restored.readiness ? { readiness: restored.readiness } : {}),
  };
  return finishLive({ live: restored.live, workout: restored.workout, base: recordBase(restored.live, ctx, plan), now });
}
