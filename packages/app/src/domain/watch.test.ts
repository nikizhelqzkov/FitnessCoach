import { CATALOG, getExercise } from '@fc/content';
import {
  SessionRecord,
  WatchMessage,
  WatchPlanMessage,
  localize,
  type Plan,
  type Profile,
  type WatchCommandMessage,
  type WatchStateMessage,
  type Workout,
} from '@fc/contracts';
import { createTranslator } from '@fc/i18n';
import { generatePlan } from '@fc/planner';
import { describe, expect, it } from 'vitest';
import { GYM, PLAN_ID, day, makeProfile } from '../../../planner/src/test-fixtures';
import {
  WatchResultInbox,
  toWatchPlan,
  trackWatchState,
  unconfirmedWork,
  watchCommand,
  watchResultRecord,
  watchStepTitle,
  watchTitle,
  watchView,
  withWatchFeedback,
} from './watch';

const t = createTranslator('bg');
const nameOf = (id: string) => {
  const card = getExercise(id);
  return card ? localize(card.name, 'bg') : id;
};
const SESSION_ID = '5b1d2c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const COMMAND_ID = '7c2e3d4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const T0 = Date.parse('2027-01-04T08:00:00.000Z');

function workoutFor(profile: Profile): Workout {
  const res = generatePlan({ profile, catalog: CATALOG, startDate: '2027-01-04', seed: 'watch', planId: PLAN_ID, createdAtUtc: '2027-01-04T07:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  const plan: Plan = res.plan;
  const w = plan.days[0]?.workout;
  if (!w) throw new Error('no workout on the first day');
  return w;
}

function final(state: 'completed' | 'stopped', stepIndex: number, seq = 9): WatchStateMessage {
  return { protocolVersion: 1, type: 'state', sessionId: SESSION_ID, seq, state, stepIndex, elapsedMs: 20 * 60_000, activeMs: 19 * 60_000, pausedMs: 60_000 };
}

describe('watch protocol on the phone', () => {
  it('builds a plan message that the watch contract accepts, with short titles', () => {
    for (const profile of [makeProfile(), makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(1, 'gym', 45)] })]) {
      const workout = workoutFor(profile);
      const plan = toWatchPlan(SESSION_ID, workout, (s) => watchStepTitle(s, t, nameOf));
      expect(WatchPlanMessage.safeParse(plan).success).toBe(true);
      expect(WatchMessage.safeParse(JSON.parse(JSON.stringify(plan))).success).toBe(true);
      expect(plan.steps).toHaveLength(workout.steps.length);
      expect(plan.mode).toBe(workout.mode);
    }
    expect(watchTitle('а'.repeat(60))).toHaveLength(40);
    expect(watchTitle('кратко')).toBe('кратко');
  });

  it('ignores older states and runs the step timer on from the last running state', () => {
    const workout = workoutFor(makeProfile());
    const plan = toWatchPlan(SESSION_ID, workout, (s) => watchStepTitle(s, t, nameOf));
    const running: WatchStateMessage = { ...final('completed', 0, 2), state: 'running', elapsedMs: 1_000, activeMs: 1_000, pausedMs: 0 };
    const track = trackWatchState(undefined, running, 5_000);
    expect(trackWatchState(track, { ...running, seq: 1, activeMs: 0 }, 6_000)).toBe(track);
    const first = plan.steps[0]?.durationMs ?? 0;
    expect(watchView(plan, track, 7_000).remainingMs).toBe(first - 3_000);
  });

  it('lets exactly one handler save a final result and keeps the watch commands for it', () => {
    const inbox = new WatchResultInbox();
    const command: WatchCommandMessage = { ...watchCommand(SESSION_ID, 3, COMMAND_ID, 'complete_set'), actualReps: 8 };
    expect(inbox.accept(command)).toBeUndefined();
    expect(inbox.accept({ ...final('completed', 0), state: 'running' })).toBeUndefined();
    expect(inbox.accept(final('completed', 0))).toBeDefined();
    expect(inbox.commandsOf(SESSION_ID)).toEqual([command]);
    expect(inbox.claim(SESSION_ID, false)).toBe('new');
    expect(inbox.claim(SESSION_ID, false)).toBe('busy');
    inbox.settle(SESSION_ID, false);
    expect(inbox.claim(SESSION_ID, false)).toBe('new');
    inbox.settle(SESSION_ID, true);
    expect(inbox.claim(SESSION_ID, false)).toBe('saved');
    expect(new WatchResultInbox().claim(SESSION_ID, true)).toBe('saved');
  });

  it('turns a final result into a valid watch record; reps come from complete_set commands', () => {
    const profile = makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(1, 'gym', 45)] });
    const workout = workoutFor(profile);
    const firstSet = workout.steps.findIndex((s) => s.type === 'set');
    const reps = watchCommand(SESSION_ID, 3, COMMAND_ID, 'complete_set');
    const record = watchResultRecord({
      final: final('stopped', firstSet + 1),
      commands: [{ ...reps, actualReps: 7 }],
      profileId: profile.id,
      timezone: 'Europe/Sofia',
      nowUtcMs: T0 + 21 * 60_000,
      context: { workout, startedUtcMs: T0, readiness: 'normal' },
    });
    expect(SessionRecord.safeParse(record).success).toBe(true);
    expect(record).toMatchObject({ sourceDevice: 'watch', state: 'stopped', activeMs: 19 * 60_000, readiness: 'normal' });
    expect(record.steps[firstSet]).toMatchObject({ completion: 'completed', actualReps: 7 });
    expect(record.steps.at(-1)?.completion).toBe('skipped');
  });

  it('records a watch-only session without steps and confirms work intervals from feedback', () => {
    const profile = makeProfile();
    const alone = watchResultRecord({ final: final('completed', 3), commands: [], profileId: profile.id, timezone: 'Europe/Sofia', nowUtcMs: T0 });
    expect(SessionRecord.safeParse(alone).success).toBe(true);
    expect(alone).toMatchObject({ template: 'FREE', steps: [], sourceDevice: 'watch' });

    const workout = workoutFor(profile);
    const done = watchResultRecord({ final: final('completed', 0), commands: [], profileId: profile.id, timezone: 'Europe/Sofia', nowUtcMs: T0, context: { workout, startedUtcMs: T0 - 20 * 60_000 } });
    const open = unconfirmedWork(done);
    expect(open).toBeGreaterThan(0);
    const confirmed = withWatchFeedback(done, { effort: 3, technique: 'good', discomfort: 'none' }, open - 1, T0 + 1_000);
    expect(SessionRecord.safeParse(confirmed).success).toBe(true);
    expect(confirmed.feedback).toMatchObject({ totalWorkIntervals: open, confirmedWorkIntervals: open - 1 });
  });
});
