import { describe, expect, it } from 'vitest';
import { createStrengthRuntime, reduceStrength, restStatus } from './strength-runtime';
import { createTimedRuntime, cuesBetween, progressTimed, reduceTimed, restoreAtCheckpoint } from './timed-runtime';

const D = [20_000, 40_000, 20_000, 40_000];

describe('timed runtime', () => {
  it('a 60 s pause extends wall time without eating the work interval', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'pause', at: 10_000 });
    rt = reduceTimed(rt, { type: 'resume', at: 70_000 });
    const p = progressTimed(rt, 75_000);
    expect(p.elapsedMs).toBe(75_000);
    expect(p.pausedMs).toBe(60_000);
    expect(p.activeMs).toBe(15_000);
    expect(p.stepIndex).toBe(0);
    expect(p.stepRemainingMs).toBe(5_000);
  });

  it('ignores duplicate commands, stale seq and restarts after a terminal state', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0, commandId: 'a', seq: 1 });
    const paused = reduceTimed(rt, { type: 'pause', at: 5_000, commandId: 'b', seq: 2 });
    expect(reduceTimed(paused, { type: 'pause', at: 6_000, commandId: 'b', seq: 3 })).toBe(paused);
    expect(reduceTimed(paused, { type: 'resume', at: 6_000, seq: 2 })).toBe(paused);
    const stopped = reduceTimed(paused, { type: 'stop', at: 7_000 });
    expect(stopped.state).toBe('stopped');
    expect(reduceTimed(stopped, { type: 'start', at: 8_000 })).toBe(stopped);
    expect(reduceTimed(stopped, { type: 'pause', at: 8_000 })).toBe(stopped);
  });

  it('a late pause after the end is not applied', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'complete', at: 120_000 });
    expect(rt.state).toBe('completed');
    expect(reduceTimed(rt, { type: 'pause', at: 121_000 }).state).toBe('completed');
  });

  it('skip jumps to the next step and records the skipped index', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'skip', at: 5_000 });
    const p = progressTimed(rt, 5_000);
    expect(p.stepIndex).toBe(1);
    expect(p.stepElapsedMs).toBe(0);
    expect(rt.skippedSteps).toEqual([0]);
  });

  it('back restarts the current step after 3 s and goes to the previous step before that', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'back', at: 30_000 });
    expect(progressTimed(rt, 30_000)).toMatchObject({ stepIndex: 1, stepElapsedMs: 0, activeMs: 20_000 });
    rt = reduceTimed(rt, { type: 'back', at: 31_000 });
    expect(progressTimed(rt, 31_000)).toMatchObject({ stepIndex: 0, stepElapsedMs: 0, activeMs: 0 });
    expect(rt.skippedMs).toBe(-31_000);
    expect(reduceTimed(createTimedRuntime(D), { type: 'back', at: 0 }).state).toBe('ready');
  });

  it('a skipped step counts again once back returns to it', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'skip', at: 5_000 });
    rt = reduceTimed(rt, { type: 'back', at: 6_000 });
    expect(progressTimed(rt, 6_000).stepIndex).toBe(0);
    expect(rt.skippedSteps).toEqual([]);
  });

  it('emits countdown and step cues, but never replays missed cues after a gap', () => {
    expect(cuesBetween(D, 16_500, 17_500)).toEqual([{ type: 'countdown', stepIndex: 0, secondsLeft: 3 }]);
    expect(cuesBetween(D, 19_500, 20_200)).toEqual([{ type: 'step_start', stepIndex: 1 }]);
    expect(cuesBetween(D, 1_000, 90_000)).toEqual([]);
    expect(cuesBetween(D, 119_500, 120_000)).toEqual([{ type: 'finished' }]);
  });

  it('restores paused at the last checkpoint when the clock base is lost', () => {
    let rt = createTimedRuntime(D);
    rt = reduceTimed(rt, { type: 'start', at: 1_000_000 });
    const restored = restoreAtCheckpoint(rt, 45_000, 500);
    const p = progressTimed(restored, 5_000);
    expect(restored.state).toBe('paused');
    expect(p.activeMs).toBe(45_000);
  });
});

describe('strength runtime', () => {
  it('rest expiry only signals readiness and does not record repetitions', () => {
    let rt = createStrengthRuntime(['s1', 's2']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 30_000, result: { actualReps: 10, loadKg: 20 }, restTargetSec: 90 });
    const status = restStatus(rt, 200_000);
    expect(status.ready).toBe(true);
    expect(rt.phase).toBe('rest');
    expect(rt.results['s2']).toBeUndefined();
    rt = reduceStrength(rt, { type: 'next_set', at: 200_000 });
    expect(rt.results['s1']?.restActualSec).toBe(170);
    expect(rt.results['s2']).toBeUndefined();
  });

  it('a double confirmation from the watch produces one record', () => {
    let rt = createStrengthRuntime(['s1', 's2']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    const once = reduceStrength(rt, { type: 'complete_set', at: 10_000, commandId: 'c1', result: { actualReps: 10 }, restTargetSec: 60 });
    const twice = reduceStrength(once, { type: 'complete_set', at: 10_100, commandId: 'c1', result: { actualReps: 10 }, restTargetSec: 60 });
    expect(twice).toBe(once);
    expect(Object.keys(twice.results)).toEqual(['s1']);
  });

  it('editing 10 → 8 reps updates the stored result', () => {
    let rt = createStrengthRuntime(['s1']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 10_000, result: { actualReps: 10, loadKg: 20 }, restTargetSec: 60 });
    rt = reduceStrength(rt, { type: 'edit_set', at: 20_000, setId: 's1', result: { actualReps: 8, loadKg: 20 } });
    expect(rt.results['s1']?.actualReps).toBe(8);
  });

  it('extends rest and adds an extra set after the given one, never before the current set', () => {
    let rt = createStrengthRuntime(['s1', 's2']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 0, result: { actualReps: 10 }, restTargetSec: 60 });
    rt = reduceStrength(rt, { type: 'extend_rest', at: 1_000, ms: 30_000 });
    expect(restStatus(rt, 70_000).ready).toBe(false);
    rt = reduceStrength(rt, { type: 'add_set', at: 2_000, newSetId: 's1x', afterSetId: 's1' });
    expect(rt.setIds).toEqual(['s1', 's1x', 's2']);
  });

  it('an added set goes to the end of the exercise and the current set stays current', () => {
    let rt = createStrengthRuntime(['a1', 'a2', 'a3', 'b1']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 0, result: { actualReps: 10 }, restTargetSec: 60 });
    rt = reduceStrength(rt, { type: 'next_set', at: 60_000 });
    rt = reduceStrength(rt, { type: 'add_set', at: 61_000, newSetId: 'a4', afterSetId: 'a3' });
    expect(rt.setIds).toEqual(['a1', 'a2', 'a3', 'a4', 'b1']);
    expect(rt.setIds[rt.index]).toBe('a2');
  });

  it('skipping the rest of an exercise marks its sets skipped and rests 0 s before the next exercise', () => {
    let rt = createStrengthRuntime(['a1', 'a2', 'a3', 'b1']);
    rt = reduceStrength(rt, { type: 'start', at: 0 });
    rt = reduceStrength(rt, { type: 'complete_set', at: 0, result: { actualReps: 10 }, restTargetSec: 60 });
    expect(reduceStrength(rt, { type: 'skip_sets', at: 1_000, setIds: ['a2', 'a3'] })).toBe(rt);
    rt = reduceStrength(rt, { type: 'next_set', at: 60_000 });
    rt = reduceStrength(rt, { type: 'skip_sets', at: 61_000, setIds: ['a2', 'a3'] });
    expect(rt.setIds[rt.index]).toBe('b1');
    expect(rt.results['a2']?.completion).toBe('skipped');
    expect(rt.results['a3']?.completion).toBe('skipped');
    expect(rt.phase).toBe('rest');
    expect(restStatus(rt, 61_000).ready).toBe(true);
  });
});
