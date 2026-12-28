import { StrengthRuntimeSnapshot, TimedRuntimeSnapshot } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { deadGapMs, monoShift, reanchorStrength, reanchorTimed } from './checkpoint';
import { createStrengthRuntime, reduceStrength, strengthElapsed } from './strength-runtime';
import { createTimedRuntime, progressTimed, reduceTimed } from './timed-runtime';

const D = [60_000, 60_000, 60_000];
const T0 = Date.parse('2027-01-04T08:00:00.000Z');
const MIN = 60_000;

function runningTimed() {
  let rt = createTimedRuntime(D);
  rt = reduceTimed(rt, { type: 'start', at: 1_000 });
  return rt;
}

describe('checkpoint resume math', () => {
  it('counts the time the app was dead as a pause, never as completed work', () => {
    const rt = runningTimed();
    // Checkpoint at the first step change: 60 s done. The app keeps running unseen until it is killed.
    const saved = { mono: 61_000, utcMs: T0 + MIN };
    expect(progressTimed(rt, saved.mono).activeMs).toBe(60_000);
    // After a reboot the monotonic clock starts near zero; 10 minutes of wall time have passed.
    const now = { mono: 4_000, utcMs: T0 + 11 * MIN };
    const restored = reanchorTimed(rt, saved, now);
    const p = progressTimed(restored, now.mono);
    expect(restored.state).toBe('paused');
    expect(p.activeMs).toBe(60_000);
    expect(p.pausedMs).toBe(10 * MIN);
    expect(p.elapsedMs).toBe(11 * MIN);
    expect(p.stepIndex).toBe(1);

    const resumed = reduceTimed(restored, { type: 'resume', at: now.mono + 5_000 });
    const later = progressTimed(resumed, now.mono + 35_000);
    expect(later.activeMs).toBe(90_000);
    expect(later.pausedMs).toBe(10 * MIN + 5_000);
  });

  it('never trusts old monotonic values: only the wall-clock gap matters', () => {
    const rt = runningTimed();
    const saved = { mono: 61_000, utcMs: T0 + MIN };
    const afterReboot = reanchorTimed(rt, saved, { mono: 2_000, utcMs: T0 + 3 * MIN });
    const sameProcess = reanchorTimed(rt, saved, { mono: 900_000_000, utcMs: T0 + 3 * MIN });
    expect(progressTimed(afterReboot, 2_000)).toEqual(progressTimed(sameProcess, 900_000_000));
    expect(monoShift(saved, { mono: 2_000, utcMs: T0 + 3 * MIN })).toBe(2_000 - 2 * MIN - 61_000);
  });

  it('a wall clock set backwards adds no time at all', () => {
    const saved = { mono: 61_000, utcMs: T0 + MIN };
    expect(deadGapMs(saved, T0)).toBe(0);
    const restored = reanchorTimed(runningTimed(), saved, { mono: 10, utcMs: T0 });
    expect(progressTimed(restored, 10)).toMatchObject({ activeMs: 60_000, pausedMs: 0, elapsedMs: 60_000 });
  });

  it('a session paused before the kill stays paused and the gap extends that pause', () => {
    const paused = reduceTimed(runningTimed(), { type: 'pause', at: 31_000 });
    const saved = { mono: 31_000, utcMs: T0 + 30_000 };
    const now = { mono: 500, utcMs: T0 + 30_000 + 5 * MIN };
    const restored = reanchorTimed(paused, saved, now);
    expect(restored.seq).toBe(paused.seq);
    expect(progressTimed(restored, now.mono)).toMatchObject({ activeMs: 30_000, pausedMs: 5 * MIN });
  });

  it('a finished runtime keeps its exact result on the new clock', () => {
    const stopped = reduceTimed(runningTimed(), { type: 'stop', at: 91_000 });
    const saved = { mono: 91_000, utcMs: T0 + 90_000 };
    const now = { mono: 7, utcMs: T0 + 60 * MIN };
    expect(progressTimed(reanchorTimed(stopped, saved, now), now.mono)).toEqual(progressTimed(stopped, saved.mono));
  });

  it('strength: recorded sets survive, the session is paused and the gap is paused time', () => {
    let rt = createStrengthRuntime(['s1', 's2', 's3']);
    rt = reduceStrength(rt, { type: 'start', at: 10_000 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 70_000, result: { actualReps: 10, loadKg: 12 }, restTargetSec: 90 });
    const saved = { mono: 70_000, utcMs: T0 + MIN };
    const now = { mono: 1_234, utcMs: T0 + 21 * MIN };
    const restored = reanchorStrength(rt, saved, now);
    expect(restored.state).toBe('paused');
    expect(restored.results).toEqual(rt.results);
    expect(strengthElapsed(restored, now.mono)).toEqual({ elapsedMs: 21 * MIN, pausedMs: 20 * MIN });
    const resumed = reduceStrength(restored, { type: 'resume', at: now.mono });
    const next = reduceStrength(resumed, { type: 'next_set', at: now.mono });
    expect(next.phase).toBe('work');
    expect(next.index).toBe(1);
  });

  it('runtimes round-trip through the stored checkpoint schema', () => {
    const timed = runningTimed();
    expect(TimedRuntimeSnapshot.parse(JSON.parse(JSON.stringify(timed)))).toEqual(timed);
    let s = createStrengthRuntime(['a', 'b']);
    s = reduceStrength(s, { type: 'start', at: 0 });
    s = reduceStrength(s, { type: 'complete_set', at: 1, result: { actualReps: 8, repsInReserve: 2, technique: 'good' }, restTargetSec: 60 });
    const moved = reanchorStrength(s, { mono: 1, utcMs: T0 }, { mono: 0, utcMs: T0 + 1 });
    expect(StrengthRuntimeSnapshot.parse(JSON.parse(JSON.stringify(moved)))).toEqual(moved);
  });
});
