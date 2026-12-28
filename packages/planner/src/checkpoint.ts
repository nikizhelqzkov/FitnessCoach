import type { StrengthRuntimeSnapshot, TimedRuntimeSnapshot } from '@fc/contracts';
import type { StrengthRuntime } from './strength-runtime';
import type { TimedRuntime } from './timed-runtime';

/** The same instant read from the monotonic clock of one process and from the wall clock. */
export interface ClockAnchor {
  mono: number;
  utcMs: number;
}

/** Wall time between the last checkpoint and now; a clock set backwards counts as no time. */
export function deadGapMs(saved: ClockAnchor, nowUtcMs: number): number {
  return Math.max(0, nowUtcMs - saved.utcMs);
}

/**
 * Offset that moves a monotonic reading of the dead process onto the current clock.
 * Old monotonic values are never compared with new ones: only the wall-clock gap is trusted,
 * and the checkpoint instant is placed exactly that gap before `now`.
 */
export function monoShift(saved: ClockAnchor, now: ClockAnchor): number {
  return now.mono - deadGapMs(saved, now.utcMs) - saved.mono;
}

const move = (t: number | null, d: number) => (t === null ? null : t + d);

/** Re-anchors a timed runtime; a session that was running is paused from the checkpoint on, so dead time is never work. */
export function reanchorTimed(rt: TimedRuntime, saved: ClockAnchor, now: ClockAnchor): TimedRuntime {
  const d = monoShift(saved, now);
  const moved: TimedRuntime = {
    ...rt,
    startedAt: move(rt.startedAt, d),
    pauseStartedAt: move(rt.pauseStartedAt, d),
    endedAt: move(rt.endedAt, d),
  };
  if (rt.state !== 'running') return moved;
  return { ...moved, state: 'paused', pauseStartedAt: saved.mono + d, seq: rt.seq + 1 };
}

export function reanchorStrength(rt: StrengthRuntime, saved: ClockAnchor, now: ClockAnchor): StrengthRuntime {
  const d = monoShift(saved, now);
  const moved: StrengthRuntime = {
    ...rt,
    startedAt: move(rt.startedAt, d),
    pauseStartedAt: move(rt.pauseStartedAt, d),
    endedAt: move(rt.endedAt, d),
    restStartedAt: move(rt.restStartedAt, d),
  };
  if (rt.state !== 'running') return moved;
  return { ...moved, state: 'paused', pauseStartedAt: saved.mono + d, seq: rt.seq + 1 };
}

// Compile-time guarantees that a runtime can be stored in, and read back from, a checkpoint.
export const timedSnapshot = (rt: TimedRuntime): TimedRuntimeSnapshot => rt;
export const strengthSnapshot = (rt: StrengthRuntime): StrengthRuntimeSnapshot => rt;
export const timedFromSnapshot = (s: TimedRuntimeSnapshot): TimedRuntime => s;
export const strengthFromSnapshot = (s: StrengthRuntimeSnapshot): StrengthRuntime => s;
