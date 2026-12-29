import { CATALOG } from '@fc/content';
import type { Plan, SetStep, Workout } from '@fc/contracts';
import {
  createStrengthRuntime,
  createTimedRuntime,
  generatePlan,
  progressTimed,
  reduceStrength,
  reduceTimed,
  type ClockAnchor,
} from '@fc/planner';
import { describe, expect, it } from 'vitest';
import { GYM, PLAN_ID, day, makeProfile } from '../../../planner/src/test-fixtures';
import { MemoryStorage } from '../storage/memory';
import { Repository } from '../storage/repository';
import { finishLive, recordBase, recordFromCheckpoint, restoreLive, startLive, toCheckpoint, type SessionContext } from './liveSession';
import { timedSteps } from './session';

const T0 = Date.parse('2027-01-04T08:00:00.000Z');
const MIN = 60_000;
const SESSION_ID = '5b1d2c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';

function planFor(profile = makeProfile()): Plan {
  const res = generatePlan({ profile, catalog: CATALOG, startDate: '2027-01-04', seed: 'live', planId: PLAN_ID, createdAtUtc: '2027-01-04T07:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

function todayWorkout(plan: Plan): Workout {
  const w = plan.days[0]?.workout;
  if (!w) throw new Error('no workout on the first day');
  return w;
}

const ctxFor = (w: Workout): SessionContext => ({ profileId: makeProfile().id, timezone: 'Europe/Sofia', workout: w, planDate: '2027-01-04', readiness: 'normal' });

async function storeAndReadBack(repo: Repository, cp: ReturnType<typeof toCheckpoint>) {
  await repo.save('checkpoints', cp);
  const back = await repo.get('checkpoints', 'active');
  if (!back) throw new Error('checkpoint lost');
  return back;
}

describe('unfinished session: checkpoint → restore → record', () => {
  it('an interval session killed after the warm-up keeps 2 minutes of progress; the dead time is a pause', async () => {
    const plan = planFor();
    const workout = todayWorkout(plan);
    const steps = timedSteps(workout);
    let live = startLive(SESSION_ID, { mono: 1_000, utcMs: T0 });
    const rt = reduceTimed(createTimedRuntime(steps.map((s) => s.durationMs)), { type: 'start', at: 1_000 });
    live = { ...live, timed: { runtime: rt, steps } };
    const saved: ClockAnchor = { mono: 121_000, utcMs: T0 + 2 * MIN };
    const cp = await storeAndReadBack(new Repository(new MemoryStorage()), toCheckpoint(live, ctxFor(workout), 'sets', saved));
    expect(cp).toMatchObject({ phase: 'sets', planDate: '2027-01-04', localDate: '2027-01-04', sessionId: SESSION_ID });

    // The process dies; after a reboot the monotonic clock is near zero and 10 minutes of wall time have passed.
    const now: ClockAnchor = { mono: 50, utcMs: T0 + 12 * MIN };
    const restored = restoreLive(cp, now);
    expect(restored.live.timed?.runtime.state).toBe('paused');
    expect(progressTimed(restored.live.timed!.runtime, now.mono)).toMatchObject({ activeMs: 2 * MIN, pausedMs: 10 * MIN });

    const record = recordFromCheckpoint(cp, 'Europe/Sofia', plan, now);
    expect(record).toMatchObject({ sessionId: SESSION_ID, planId: PLAN_ID, planDate: '2027-01-04', state: 'stopped', readiness: 'normal' });
    expect(record).toMatchObject({ activeMs: 2 * MIN, pausedMs: 10 * MIN, elapsedMs: 12 * MIN });
    const work = record.steps.filter((s) => s.type === 'timed' && s.kind === 'work');
    expect(work.every((s) => s.completion !== 'completed')).toBe(true);
    expect(record.steps.filter((s) => s.type === 'timed' && s.kind === 'warmup').every((s) => s.completion === 'completed')).toBe(true);
  });

  it('resuming continues on the new clock and the final record still excludes the dead time', () => {
    const plan = planFor();
    const workout = todayWorkout(plan);
    const steps = timedSteps(workout);
    const rt = reduceTimed(createTimedRuntime(steps.map((s) => s.durationMs)), { type: 'start', at: 1_000 });
    const live = { ...startLive(SESSION_ID, { mono: 1_000, utcMs: T0 }), timed: { runtime: rt, steps } };
    const cp = toCheckpoint(live, ctxFor(workout), 'sets', { mono: 61_000, utcMs: T0 + MIN });
    const now: ClockAnchor = { mono: 7_000, utcMs: T0 + 6 * MIN };
    const restored = restoreLive(cp, now);
    const resumed = reduceTimed(restored.live.timed!.runtime, { type: 'resume', at: now.mono });
    const end: ClockAnchor = { mono: now.mono + MIN, utcMs: now.utcMs + MIN };
    const record = finishLive({
      live: { ...restored.live, timed: { runtime: resumed, steps } },
      workout,
      base: recordBase(restored.live, ctxFor(workout), plan),
      now: end,
      feedback: { effort: 5, technique: 'good', discomfort: 'none', stopReason: 'time' },
    });
    expect(record).toMatchObject({ state: 'stopped', activeMs: 2 * MIN, pausedMs: 5 * MIN, elapsedMs: 7 * MIN, startedAtUtc: '2027-01-04T08:00:00.000Z' });
  });

  it('a strength session keeps confirmed and added sets; unfinished sets are skipped', () => {
    const profile = makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(1, 'gym', 45)] });
    const plan = planFor(profile);
    const workout = todayWorkout(plan);
    expect(workout.mode).toBe('strength');
    const sets = workout.steps.filter((s): s is SetStep => s.type === 'set');
    const first = sets[0]!;
    const extra: SetStep = { ...first, id: `${first.id}+x`, setIndex: 2, setCount: 2 };
    let srt = reduceStrength(createStrengthRuntime(sets.map((s) => s.id)), { type: 'start', at: 400_000 });
    srt = reduceStrength(srt, { type: 'complete_set', at: 460_000, result: { actualReps: 10, loadKg: 15, repsInReserve: 2, technique: 'good' }, restTargetSec: 60 });
    srt = reduceStrength(srt, { type: 'next_set', at: 520_000 });
    srt = reduceStrength(srt, { type: 'add_set', at: 520_000, newSetId: extra.id, afterSetId: first.id });
    srt = reduceStrength(srt, { type: 'complete_set', at: 560_000, result: { actualReps: 8, loadKg: 15 }, restTargetSec: 60 });
    const live = {
      ...startLive(SESSION_ID, { mono: 100_000, utcMs: T0 }),
      auxPausedMs: 30_000,
      strength: { runtime: srt, sets: [...sets, extra] },
    };
    const cp = toCheckpoint(live, { ...ctxFor(workout), profileId: profile.id }, 'sets', { mono: 560_000, utcMs: T0 + 460_000 });
    const record = recordFromCheckpoint(cp, 'Europe/Sofia', plan, { mono: 3, utcMs: T0 + 460_000 + 15 * MIN });
    const recorded = record.steps.filter((s) => s.type === 'set');
    expect(recorded.find((s) => s.id === first.id)).toMatchObject({ completion: 'completed', actualReps: 10, loadKg: 15 });
    expect(recorded.find((s) => s.id === extra.id)).toMatchObject({ completion: 'completed', actualReps: 8 });
    expect(recorded.filter((s) => s.completion === 'completed')).toHaveLength(2);
    expect(record.state).toBe('stopped');
    expect(record.pausedMs).toBe(15 * MIN + 30_000);
    expect(record.elapsedMs).toBe(460_000 + 15 * MIN);
  });
});
