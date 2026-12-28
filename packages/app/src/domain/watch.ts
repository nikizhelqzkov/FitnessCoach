import {
  TERMINAL_STATES,
  WATCH_PROTOCOL_VERSION,
  type PlanStep,
  type Readiness,
  type SessionRecord,
  type SessionStep,
  type WatchAckMessage,
  type WatchCommandMessage,
  type WatchCommandName,
  type WatchMessage,
  type WatchPlanMessage,
  type WatchStateMessage,
  type WatchStep,
  type Workout,
} from '@fc/contracts';
import { getExercise } from '@fc/content';
import { createSessionRecord, localDateOf, toIsoUtc } from '@fc/planner';

/** Wear Data Layer link to the paired watch (protocol v1). Android only; absent elsewhere. */
export interface WearBridge {
  isWatchConnected(): Promise<boolean>;
  /** Each resolves false when no connected watch received the message. */
  sendPlan(message: WatchPlanMessage): Promise<boolean>;
  sendCommand(message: WatchCommandMessage): Promise<boolean>;
  sendAck(message: WatchAckMessage): Promise<boolean>;
  /** Validated messages, including results that arrived while the app was not running. */
  onMessage(listener: (message: WatchMessage) => void): () => void;
}

type T = (key: string, params?: Record<string, string | number>) => string;

export const WATCH_TITLE_MAX = 40;
export const WATCH_MAX_STEPS = 400;
const PLAN_SEQ = 1;

export function watchTitle(text: string): string {
  return text.length <= WATCH_TITLE_MAX ? text : `${text.slice(0, WATCH_TITLE_MAX - 1)}…`;
}

export function watchStepTitle(step: PlanStep, t: T, nameOf: (exerciseId: string) => string): string {
  if (step.type === 'set') return watchTitle(`${nameOf(step.exerciseId)} ${step.setIndex}/${step.setCount}`);
  const kind = t(`stepKinds.${step.kind}`);
  if (!step.exerciseId || step.kind === 'rest') return watchTitle(kind);
  return watchTitle(step.kind === 'work' ? nameOf(step.exerciseId) : `${kind} · ${nameOf(step.exerciseId)}`);
}

export function canRunOnWatch(workout: Workout): boolean {
  return workout.steps.length <= WATCH_MAX_STEPS;
}

export function toWatchPlan(sessionId: string, workout: Workout, titleOf: (step: PlanStep) => string): WatchPlanMessage {
  const steps = workout.steps.map((s): WatchStep =>
    s.type === 'timed'
      ? { id: s.id, kind: s.kind, title: watchTitle(titleOf(s)), durationMs: s.durationMs }
      : {
          id: s.id,
          kind: 'set',
          title: watchTitle(titleOf(s)),
          targetRepMin: s.targetRepMin,
          targetRepMax: s.targetRepMax,
          ...(s.suggestedLoadKg === undefined ? {} : { lastLoadKg: s.suggestedLoadKg }),
          restTargetSec: s.restTargetSec,
        },
  );
  return { protocolVersion: WATCH_PROTOCOL_VERSION, type: 'plan', sessionId, seq: PLAN_SEQ, mode: workout.mode, steps };
}

export function watchCommand(sessionId: string, seq: number, commandId: string, command: WatchCommandName): WatchCommandMessage {
  return { protocolVersion: WATCH_PROTOCOL_VERSION, type: 'command', sessionId, seq, commandId, command };
}

export function watchAck(sessionId: string, seq: number, ackCommandId: string): WatchAckMessage {
  return { protocolVersion: WATCH_PROTOCOL_VERSION, type: 'ack', sessionId, seq, ackCommandId };
}

export const isFinalState = (m: WatchStateMessage) => TERMINAL_STATES.includes(m.state);

/** The newest state of one watch session and the active time at which its current step began. */
export interface WatchTrack {
  state: WatchStateMessage;
  stepStartActiveMs?: number;
  receivedAt: number;
}

/** Older or repeated messages (by `seq`) are ignored; a step change marks the start of the new step. */
export function trackWatchState(prev: WatchTrack | undefined, message: WatchStateMessage, receivedAt: number): WatchTrack {
  if (prev && message.seq <= prev.state.seq) return prev;
  if (!prev) return { state: message, receivedAt };
  if (message.stepIndex !== prev.state.stepIndex) return { state: message, stepStartActiveMs: message.activeMs, receivedAt };
  return { ...prev, state: message, receivedAt };
}

export interface WatchView {
  step?: WatchStep;
  stepIndex: number;
  remainingMs?: number;
  heartRateBpm?: number;
}

/** What the phone shows of the watch session; time runs on from the last message while the watch is running. */
export function watchView(plan: WatchPlanMessage, track: WatchTrack, now: number): WatchView {
  const { state } = track;
  const step = plan.steps[state.stepIndex];
  const active = state.activeMs + (state.state === 'running' ? Math.max(0, now - track.receivedAt) : 0);
  const before = plan.steps.slice(0, state.stepIndex);
  const start = track.stepStartActiveMs ?? (before.every((s) => s.durationMs !== undefined) ? before.reduce((a, s) => a + (s.durationMs ?? 0), 0) : undefined);
  const remainingMs = step?.durationMs !== undefined && start !== undefined ? Math.max(0, start + step.durationMs - active) : undefined;
  return {
    stepIndex: state.stepIndex,
    ...(step ? { step } : {}),
    ...(remainingMs === undefined ? {} : { remainingMs }),
    ...(state.heartRateBpm === undefined ? {} : { heartRateBpm: state.heartRateBpm }),
  };
}

export type ClaimResult = 'new' | 'busy' | 'saved';

/** Buffers the watch's commands per session and lets exactly one handler save each final result. */
export class WatchResultInbox {
  private readonly commands = new Map<string, Map<string, WatchCommandMessage>>();
  private readonly busy = new Set<string>();
  private readonly saved = new Set<string>();

  /** Returns final states (every time they arrive); commands are kept for the record. */
  accept(message: WatchMessage): WatchStateMessage | undefined {
    if (message.type === 'command') {
      const byId = this.commands.get(message.sessionId) ?? new Map<string, WatchCommandMessage>();
      byId.set(message.commandId, message);
      this.commands.set(message.sessionId, byId);
      return undefined;
    }
    return message.type === 'state' && isFinalState(message) ? message : undefined;
  }

  commandsOf(sessionId: string): WatchCommandMessage[] {
    return [...(this.commands.get(sessionId)?.values() ?? [])].sort((a, b) => a.seq - b.seq);
  }

  claim(sessionId: string, alreadySaved: boolean): ClaimResult {
    if (alreadySaved || this.saved.has(sessionId)) return 'saved';
    if (this.busy.has(sessionId)) return 'busy';
    this.busy.add(sessionId);
    return 'new';
  }

  /** After a failed save the next resend from the watch may try again. */
  settle(sessionId: string, saved: boolean): void {
    this.busy.delete(sessionId);
    if (!saved) return;
    this.saved.add(sessionId);
    this.commands.delete(sessionId);
  }
}

/** The phone's own record of a session it handed to the watch. */
export interface WatchSessionContext {
  workout: Workout;
  startedUtcMs: number;
  planDate?: string;
  readiness?: Readiness;
  plan?: { id: string; revision: number };
}

export interface WatchResultInput {
  final: WatchStateMessage;
  commands: readonly WatchCommandMessage[];
  profileId: string;
  timezone: string;
  nowUtcMs: number;
  /** Absent for a session started on the watch alone. */
  context?: WatchSessionContext;
}

// The protocol carries repetitions only on complete_set commands; they fill the passed sets in order.
function markSteps(steps: readonly SessionStep[], final: WatchStateMessage, commands: readonly WatchCommandMessage[]): SessionStep[] {
  const reps = commands.filter((c) => c.command === 'complete_set');
  const passed = final.state === 'completed' ? steps.length : final.stepIndex;
  return steps.map((s, i): SessionStep => {
    if (i < passed && s.type === 'set') {
      const done = reps.shift();
      if (!done) return { ...s, completion: 'skipped' };
      return { ...s, completion: 'completed', ...(done.actualReps === undefined ? {} : { actualReps: done.actualReps }) };
    }
    if (i < passed && s.type === 'timed') return { ...s, completion: s.kind === 'work' ? 'unconfirmed' : 'completed' };
    if (i === passed && s.type === 'timed' && final.activeMs > 0) return { ...s, completion: 'partial' };
    return { ...s, completion: 'skipped' };
  });
}

function totals(final: WatchStateMessage, startedUtcMs: number, nowUtcMs: number) {
  return {
    state: final.state,
    seq: final.seq,
    startedAtUtc: toIsoUtc(startedUtcMs),
    endedAtUtc: toIsoUtc(startedUtcMs + final.elapsedMs),
    elapsedMs: final.elapsedMs,
    activeMs: final.activeMs,
    pausedMs: final.pausedMs,
    updatedAtUtc: toIsoUtc(nowUtcMs),
  };
}

/** Converts the watch's final result into the session record that the phone stores (source `watch`). */
export function watchResultRecord(input: WatchResultInput): SessionRecord {
  const { final, context, profileId, timezone, nowUtcMs } = input;
  if (!context) {
    const startedUtcMs = nowUtcMs - final.elapsedMs;
    // The watch alone only runs its short interval demo; its steps are not known to the phone.
    return {
      schemaVersion: 1,
      sessionId: final.sessionId,
      profileId,
      template: 'FREE',
      localDate: localDateOf(startedUtcMs, timezone),
      timezone,
      mode: 'intervals',
      plannedMinutes: Math.min(180, Math.max(1, Math.round(final.activeMs / 60_000))),
      exerciseVersionIds: [],
      sourceDevice: 'watch',
      steps: [],
      ...totals(final, startedUtcMs, nowUtcMs),
    };
  }
  const base = createSessionRecord({
    sessionId: final.sessionId,
    profileId,
    workout: context.workout,
    timezone,
    sourceDevice: 'watch',
    nowUtcMs: context.startedUtcMs,
    ...(context.plan && context.planDate ? { plan: { ...context.plan, date: context.planDate } } : {}),
    versionOf: (id) => getExercise(id)?.version ?? 1,
  });
  return {
    ...base,
    ...(context.readiness ? { readiness: context.readiness } : {}),
    steps: markSteps(base.steps, final, input.commands),
    ...totals(final, context.startedUtcMs, nowUtcMs),
  };
}

/** Elapsed work intervals the person can still confirm in the feedback form. */
export function unconfirmedWork(record: SessionRecord): number {
  return record.steps.filter((s) => s.type === 'timed' && s.kind === 'work' && s.completion === 'unconfirmed').length;
}

/** Feedback after a watch session: confirmed work intervals become completed, the rest stay unconfirmed. */
export function withWatchFeedback(
  record: SessionRecord,
  feedback: NonNullable<SessionRecord['feedback']>,
  confirmedWork: number | undefined,
  nowUtcMs: number,
): SessionRecord {
  let left = confirmedWork ?? 0;
  const steps = record.steps.map((s): SessionStep => {
    if (s.type !== 'timed' || s.kind !== 'work' || s.completion !== 'unconfirmed' || left <= 0) return s;
    left--;
    return { ...s, completion: 'completed' };
  });
  const work = steps.filter((s) => s.type === 'timed' && s.kind === 'work');
  const counts =
    work.length > 0
      ? { totalWorkIntervals: work.length, confirmedWorkIntervals: work.filter((s) => s.completion === 'completed').length }
      : {};
  return { ...record, steps, feedback: { ...feedback, ...counts }, updatedAtUtc: toIsoUtc(nowUtcMs) };
}
