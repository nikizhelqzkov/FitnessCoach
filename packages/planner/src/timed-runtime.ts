import type { SessionState } from '@fc/contracts';

/**
 * Timed (interval/cardio/recovery) session runtime. Pure: every transition receives the
 * current reading of a monotonic clock. Truth is start + pauses + skips, never counted ticks.
 */
export interface TimedRuntime {
  readonly state: SessionState;
  readonly durationsMs: readonly number[];
  readonly totalMs: number;
  readonly startedAt: number | null;
  readonly pausedAccumMs: number;
  readonly pauseStartedAt: number | null;
  readonly endedAt: number | null;
  readonly skippedMs: number;
  readonly skippedSteps: readonly number[];
  readonly seq: number;
  readonly recentCommandIds: readonly string[];
}

export type TimedCommand =
  | { type: 'start' | 'pause' | 'resume' | 'skip' | 'back' | 'stop' | 'complete'; at: number; commandId?: string; seq?: number };

const MAX_REMEMBERED_COMMANDS = 64;
/** "Back" within the first seconds of a step goes to the previous step; later it restarts the current one. */
export const BACK_TO_PREVIOUS_MS = 3_000;

export function createTimedRuntime(durationsMs: readonly number[]): TimedRuntime {
  return {
    state: 'ready',
    durationsMs,
    totalMs: durationsMs.reduce((a, b) => a + b, 0),
    startedAt: null,
    pausedAccumMs: 0,
    pauseStartedAt: null,
    endedAt: null,
    skippedMs: 0,
    skippedSteps: [],
    seq: 0,
    recentCommandIds: [],
  };
}

export interface TimedProgress {
  elapsedMs: number;
  pausedMs: number;
  activeMs: number;
  stepIndex: number;
  stepElapsedMs: number;
  stepRemainingMs: number;
  finished: boolean;
}

export function stepIndexAt(durationsMs: readonly number[], activeMs: number): { index: number; offset: number } {
  let acc = 0;
  for (let i = 0; i < durationsMs.length; i++) {
    const d = durationsMs[i] as number;
    if (activeMs < acc + d) return { index: i, offset: activeMs - acc };
    acc += d;
  }
  return { index: Math.max(0, durationsMs.length - 1), offset: durationsMs.at(-1) ?? 0 };
}

export function progressTimed(rt: TimedRuntime, now: number): TimedProgress {
  if (rt.startedAt === null) {
    return { elapsedMs: 0, pausedMs: 0, activeMs: 0, stepIndex: 0, stepElapsedMs: 0, stepRemainingMs: rt.durationsMs[0] ?? 0, finished: false };
  }
  const end = rt.endedAt ?? now;
  const elapsedMs = Math.max(0, end - rt.startedAt);
  const openPause = rt.pauseStartedAt !== null ? Math.max(0, end - rt.pauseStartedAt) : 0;
  const pausedMs = rt.pausedAccumMs + openPause;
  const activeMs = Math.min(rt.totalMs, Math.max(0, elapsedMs - pausedMs + rt.skippedMs));
  const { index, offset } = stepIndexAt(rt.durationsMs, activeMs);
  const stepDur = rt.durationsMs[index] ?? 0;
  return {
    elapsedMs,
    pausedMs,
    activeMs,
    stepIndex: index,
    stepElapsedMs: offset,
    stepRemainingMs: Math.max(0, stepDur - offset),
    finished: activeMs >= rt.totalMs,
  };
}

function remember(rt: TimedRuntime, cmd: TimedCommand): Pick<TimedRuntime, 'seq' | 'recentCommandIds'> {
  const ids = cmd.commandId ? [...rt.recentCommandIds, cmd.commandId].slice(-MAX_REMEMBERED_COMMANDS) : rt.recentCommandIds;
  return { seq: Math.max(rt.seq + 1, cmd.seq ?? 0), recentCommandIds: ids };
}

function isIgnored(rt: TimedRuntime, cmd: TimedCommand): boolean {
  if (cmd.commandId && rt.recentCommandIds.includes(cmd.commandId)) return true;
  if (cmd.seq !== undefined && cmd.seq <= rt.seq) return true;
  return rt.state === 'completed' || rt.state === 'stopped';
}

function resumeTimed(rt: TimedRuntime, base: TimedRuntime, at: number): TimedRuntime {
  if (rt.state !== 'paused' || rt.pauseStartedAt === null) return rt;
  return {
    ...base,
    state: 'running',
    pausedAccumMs: rt.pausedAccumMs + Math.max(0, at - rt.pauseStartedAt),
    pauseStartedAt: null,
  };
}

function skipTimed(rt: TimedRuntime, base: TimedRuntime, at: number): TimedRuntime {
  if (rt.state !== 'running' && rt.state !== 'paused') return rt;
  const p = progressTimed(rt, at);
  if (p.finished) return rt;
  return {
    ...base,
    skippedMs: rt.skippedMs + p.stepRemainingMs,
    skippedSteps: [...rt.skippedSteps, p.stepIndex],
  };
}

/** Rewinds by moving the skip offset back (it may become negative); steps from the target on count as not skipped. */
function backTimed(rt: TimedRuntime, base: TimedRuntime, at: number): TimedRuntime {
  if (rt.state !== 'running' && rt.state !== 'paused') return rt;
  const p = progressTimed(rt, at);
  if (p.finished) return rt;
  const toPrevious = p.stepElapsedMs < BACK_TO_PREVIOUS_MS && p.stepIndex > 0;
  const target = toPrevious ? p.stepIndex - 1 : p.stepIndex;
  const rewindMs = p.stepElapsedMs + (toPrevious ? (rt.durationsMs[target] ?? 0) : 0);
  return {
    ...base,
    skippedMs: rt.skippedMs - rewindMs,
    skippedSteps: rt.skippedSteps.filter((i) => i < target),
  };
}

function stopTimed(rt: TimedRuntime, base: TimedRuntime, at: number): TimedRuntime {
  if (rt.state === 'ready') return { ...base, state: 'stopped', endedAt: at };
  const closePause = rt.pauseStartedAt !== null ? Math.max(0, at - rt.pauseStartedAt) : 0;
  return { ...base, state: 'stopped', endedAt: at, pausedAccumMs: rt.pausedAccumMs + closePause, pauseStartedAt: null };
}

function completeTimed(rt: TimedRuntime, base: TimedRuntime, at: number): TimedRuntime {
  if (rt.state !== 'running') return rt;
  if (!progressTimed(rt, at).finished) return rt;
  return { ...base, state: 'completed', endedAt: at };
}

/** Idempotent reducer: duplicate commandIds and stale seq values are ignored; terminal states never restart. */
export function reduceTimed(rt: TimedRuntime, cmd: TimedCommand): TimedRuntime {
  if (isIgnored(rt, cmd)) return rt;
  const base = { ...rt, ...remember(rt, cmd) };
  switch (cmd.type) {
    case 'start':
      return rt.state === 'ready' ? { ...base, state: 'running', startedAt: cmd.at } : rt;
    case 'pause':
      return rt.state === 'running' ? { ...base, state: 'paused', pauseStartedAt: cmd.at } : rt;
    case 'resume':
      return resumeTimed(rt, base, cmd.at);
    case 'skip':
      return skipTimed(rt, base, cmd.at);
    case 'back':
      return backTimed(rt, base, cmd.at);
    case 'stop':
      return stopTimed(rt, base, cmd.at);
    case 'complete':
      return completeTimed(rt, base, cmd.at);
  }
}

/**
 * Restores a session after the clock base became invalid (process death or reboot):
 * resumes in paused state at the last persisted checkpoint and waits for the person to confirm.
 */
export function restoreAtCheckpoint(rt: TimedRuntime, checkpointActiveMs: number, now: number): TimedRuntime {
  const active = Math.max(0, Math.min(rt.totalMs, checkpointActiveMs));
  return {
    ...rt,
    state: 'paused',
    startedAt: now - active,
    pausedAccumMs: 0,
    pauseStartedAt: now,
    skippedMs: 0,
    endedAt: null,
    seq: rt.seq + 1,
  };
}

export type Cue =
  | { type: 'step_start'; stepIndex: number }
  | { type: 'countdown'; stepIndex: number; secondsLeft: 1 | 2 | 3 }
  | { type: 'finished' };

/**
 * Audio/vibration cues crossed between two readings. Large gaps (app returned from background)
 * produce no cues so missed signals are never replayed.
 */
export function cuesBetween(durationsMs: readonly number[], prevActiveMs: number, activeMs: number, maxGapMs = 2_000): Cue[] {
  if (activeMs <= prevActiveMs || activeMs - prevActiveMs > maxGapMs) return [];
  const cues: Cue[] = [];
  const within = (t: number) => t > prevActiveMs && t <= activeMs;
  let acc = 0;
  durationsMs.forEach((d, i) => {
    const end = acc + d;
    for (const s of [3, 2, 1] as const) {
      if (d > s * 1000 && within(end - s * 1000)) cues.push({ type: 'countdown', stepIndex: i, secondsLeft: s });
    }
    if (within(end)) cues.push(i === durationsMs.length - 1 ? { type: 'finished' } : { type: 'step_start', stepIndex: i + 1 });
    acc = end;
  });
  return cues;
}
