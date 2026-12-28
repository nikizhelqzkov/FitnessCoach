import type { ExerciseCard, Plan, Profile } from '@fc/contracts';
import { Plan as PlanSchema } from '@fc/contracts';
import { CATALOG, getExercise } from '@fc/content';
import { createTranslator } from '@fc/i18n';
import { describe, expect, it } from 'vitest';
import { generatePlan, workoutTotalMs, type GenerateResult } from './generate';
import { isEligible } from './catalog';
import { mulberry32 } from './rng';
import { GYM, HOME_BARE, PLAN_ID, day, makeProfile } from './test-fixtures';
import type { Equipment, ExcludableTag, Location } from '@fc/contracts';
import { EQUIPMENT, EXCLUDABLE_TAGS, GOALS, TRAINING_STYLES } from '@fc/contracts';

const START = '2027-01-04';

function gen(profile: Profile, seed = 'seed-1'): GenerateResult {
  return generatePlan({ profile, catalog: CATALOG, startDate: START, seed, planId: PLAN_ID, createdAtUtc: '2027-01-04T08:00:00.000Z' });
}

function okPlan(profile: Profile): Plan {
  const res = gen(profile);
  if (res.status !== 'ok') throw new Error(`expected ok, got ${res.status}: ${res.reasonCodes.join(',')}`);
  return res.plan;
}

const exercisesOf = (plan: Plan): ExerciseCard[] =>
  plan.days.flatMap((d) => d.workout?.steps ?? []).flatMap((s) => (s.exerciseId ? [getExercise(s.exerciseId) as ExerciseCard] : []));

describe('generatePlan – basics', () => {
  it('produces a schema-valid 56-day plan with the next 7 days concretised', () => {
    const plan = okPlan(makeProfile());
    expect(PlanSchema.parse(plan)).toBeTruthy();
    expect(plan.days).toHaveLength(56);
    const firstWeek = plan.days.slice(0, 7).filter((d) => d.kind === 'training');
    expect(firstWeek).toHaveLength(3);
    expect(firstWeek.every((d) => d.workout)).toBe(true);
    expect(plan.days.slice(7).some((d) => d.workout)).toBe(false);
  });

  it('15-minute interval sessions last exactly 900 000 ms including transitions', () => {
    const plan = okPlan(makeProfile());
    for (const d of plan.days.filter((x) => x.workout?.mode === 'intervals')) {
      expect(workoutTotalMs(d.workout!)).toBe(900_000);
    }
  });

  it('is deterministic for the same seed', () => {
    expect(gen(makeProfile(), 'abc')).toEqual(gen(makeProfile(), 'abc'));
  });

  it('blocks automatic planning on reported contraindications and for minors', () => {
    const blocked = gen(makeProfile({ safety: { doctorProhibition: false, symptomsOnExertion: true, currentPain: false, specialConditions: false, unsure: false } }));
    expect(blocked).toEqual({ status: 'blocked', reasonCodes: ['safety_symptoms_on_exertion'] });
    expect(gen(makeProfile({ age: 16 })).status).toBe('blocked');
  });

  it('explains impossible profiles instead of failing silently', () => {
    const res = gen(makeProfile({ schedule: [] }));
    expect(res).toEqual({ status: 'impossible', reasonCodes: ['no_schedule'] });
  });
});

describe('generatePlan – equipment & restrictions', () => {
  it('no equipment, no floor and no jumping never yields bar, floor bridge or jumps', () => {
    const bare: Location = { ...HOME_BARE, equipment: [], floorAvailable: false };
    const plan = okPlan(makeProfile({ locations: [bare], excludedTags: ['jumping'] }));
    const ids = exercisesOf(plan).map((e) => e.id);
    expect(ids).not.toContain('bw.glute_bridge');
    expect(ids.some((id) => id.startsWith('bb.'))).toBe(false);
    expect(exercisesOf(plan).every((e) => !e.tags.includes('floor') && e.impact !== 'high')).toBe(true);
  });

  it('fitness-only 2 × 45 min gym plan has sets on A/B days and no interval rounds', () => {
    const plan = okPlan(
      makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(2, 'gym', 45), day(5, 'gym', 45)] }),
    );
    const training = plan.days.filter((d) => d.workout);
    expect(training.map((d) => d.template)).toEqual(['FA', 'FB']);
    for (const d of training) {
      expect(d.workout!.mode).toBe('strength');
      expect(d.workout!.intervals).toBeUndefined();
      expect(d.workout!.steps.some((s) => s.type === 'set')).toBe(true);
      expect(d.workout!.estimatedSec).toBeLessThanOrEqual(45 * 60);
    }
    const a = new Set(training[0]!.workout!.steps.flatMap((s) => (s.type === 'set' ? [s.exerciseId] : [])));
    const b = new Set(training[1]!.workout!.steps.flatMap((s) => (s.type === 'set' ? [s.exerciseId] : [])));
    expect([...a].some((id) => !b.has(id))).toBe(true);
  });

  it('beginner at the gym gets the spec A/B example: compound machines on A, variants on B', () => {
    const plan = okPlan(
      makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(2, 'gym', 45), day(5, 'gym', 45)] }),
    );
    const [a, b] = plan.days.filter((d) => d.workout).map((d) => d.workout!);
    const ids = (w: typeof a) => [...new Set(w!.steps.flatMap((s) => (s.type === 'set' ? [s.exerciseId] : [])))];
    expect(ids(a)).toEqual(expect.arrayContaining(['m.leg_press', 'm.chest_press', 'm.leg_curl']));
    expect(ids(a).some((id) => id === 'm.seated_row' || id === 'm.lat_pulldown')).toBe(true);
    expect(ids(b)).toEqual(expect.arrayContaining(['m.incline_press']));
    expect(ids(a).concat(ids(b)).some((id) => getExercise(id)!.accessory)).toBe(false);
    const ex = a!.steps.filter((s) => s.type === 'set').map((s) => getExercise(s.exerciseId)!);
    expect(ex.filter((e) => e.category === 'machines').length).toBeGreaterThanOrEqual(3);
  });

  it('4 days upper/lower split for an experienced muscle goal', () => {
    const plan = okPlan(
      makeProfile({
        trainingStyle: 'fitness',
        goal: 'muscle',
        weightExperience: 'regular',
        locations: [GYM],
        schedule: [day(1, 'gym', 60), day(2, 'gym', 60), day(4, 'gym', 60), day(6, 'gym', 60)],
      }),
    );
    expect(plan.days.slice(0, 7).filter((d) => d.template).map((d) => d.template)).toEqual(['UPPER', 'LOWER', 'UPPER', 'LOWER']);
  });

  it('home with dumbbells only never schedules machines', () => {
    const home: Location = { ...HOME_BARE, equipment: ['dumbbells', 'chair'] };
    const plan = okPlan(makeProfile({ trainingStyle: 'fitness', locations: [home], schedule: [day(1, 'home', 30), day(3, 'home', 30), day(6, 'home', 30)] }));
    expect(exercisesOf(plan).some((e) => e.category === 'machines')).toBe(false);
  });

  it('mixed week keeps per-day minutes and modes', () => {
    const home: Location = { ...HOME_BARE, id: 'home2', equipment: ['dumbbells', 'chair'] };
    const plan = okPlan(
      makeProfile({
        trainingStyle: 'mixed',
        locations: [GYM, HOME_BARE, home],
        schedule: [day(1, 'gym', 45), day(3, 'home', 15), day(6, 'home2', 30)],
      }),
    );
    const wk = plan.days.slice(0, 7).filter((d) => d.workout);
    expect(wk.map((d) => [d.workout!.mode, d.workout!.plannedMinutes])).toEqual([
      ['strength', 45],
      ['intervals', 15],
      ['strength', 30],
    ]);
  });

  it('second of two consecutive heavy days is light', () => {
    const plan = okPlan(makeProfile({ schedule: [day(6, 'home', 15), day(7, 'home', 15)] }));
    const wk = plan.days.filter((d) => d.workout);
    expect(wk.map((d) => d.workout!.intensity)).toEqual(['normal', 'light']);
  });
});

describe('generatePlan – randomised invariants (≥1000 profiles)', () => {
  const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;

  it('respects equipment, restrictions, timing and never produces negative durations', () => {
    const r = mulberry32(20261227);
    const seenCodes = new Set<string>();
    let ok = 0;
    let other = 0;
    for (let i = 0; i < 1200; i++) {
      const equipment = EQUIPMENT.filter(() => r() < 0.3) as Equipment[];
      const location: Location = {
        id: 'loc',
        kind: pick(r, ['home', 'outdoor', 'gym', 'custom'] as const),
        name: 'x',
        equipment,
        floorAvailable: r() < 0.6,
        noiseSensitive: r() < 0.4,
      };
      const excludedTags = EXCLUDABLE_TAGS.filter(() => r() < 0.15) as ExcludableTag[];
      const weekdays = [1, 2, 3, 4, 5, 6, 7].filter(() => r() < 0.45);
      const profile = makeProfile({
        goal: pick(r, GOALS),
        trainingStyle: pick(r, TRAINING_STYLES),
        weightExperience: pick(r, ['beginner', 'returning', 'regular'] as const),
        locations: [location],
        excludedTags,
        schedule: weekdays.map((w) => day(w, 'loc', pick(r, [15, 30, 45, 60]), pick(r, ['auto', 'fitness', 'calisthenics'] as const))),
      });
      const res = gen(profile, `s${i}`);
      for (const c of res.status === 'ok' ? res.warnings : res.reasonCodes) seenCodes.add(c);
      if (res.status !== 'ok') {
        other++;
        expect(res.reasonCodes.length).toBeGreaterThan(0);
        continue;
      }
      ok++;
      const ctx = {
        equipment: new Set(equipment),
        floor: location.floorAvailable,
        quiet: location.noiseSensitive,
        excludedTags: new Set(excludedTags),
        allowBarbell: false,
        requireReviewed: false,
      };
      for (const d of res.plan.days) {
        const w = d.workout;
        if (!w) continue;
        for (const s of w.steps) {
          if (s.type === 'timed') expect(s.durationMs).toBeGreaterThan(0);
          const card = s.exerciseId ? getExercise(s.exerciseId) : undefined;
          if (!card || card.kind !== 'main') continue;
          const ctxForDay = w.template === 'D' ? { ...ctx, floor: false, quiet: true } : ctx;
          const mode = w.mode === 'strength' ? 'strength' : w.mode === 'cardio' ? 'cardio' : 'intervals';
          expect(isEligible(card, ctxForDay, mode), `${card.id} in ${w.template}`).toBe(true);
        }
        if (w.mode === 'intervals' && w.plannedMinutes === 15) expect(workoutTotalMs(w)).toBe(900_000);
        if (w.mode === 'strength' && !w.reasonCodes.includes('over_time_budget')) {
          expect(w.estimatedSec).toBeLessThanOrEqual(w.plannedMinutes * 60);
        }
      }
    }
    expect(ok + other).toBe(1200);
    expect(ok).toBeGreaterThan(600);
    const t = createTranslator('bg');
    for (const code of seenCodes) {
      if (code.startsWith('safety_')) continue;
      expect(t(`reasons.${code}`), code).not.toBe(`reasons.${code}`);
    }
  });
});
