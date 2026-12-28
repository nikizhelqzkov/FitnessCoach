import { FreeWorkoutSpec, WorkoutTemplate, type ExcludableTag } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import { describe, expect, it } from 'vitest';
import { hasEquipment, primaryEquipment } from './catalog';
import { buildFreeWorkout, freeCandidates } from './free';
import { GYM, HOME_BARE, makeProfile } from './test-fixtures';

const profile = makeProfile({ locations: [HOME_BARE, GYM] });

describe('free workout', () => {
  it('offers only exercises the plan would allow at that place', () => {
    const excluded: ExcludableTag[] = ['floor', 'jumping'];
    const p = makeProfile({ locations: [HOME_BARE], excludedTags: excluded });
    const home = freeCandidates(p, CATALOG, 'home', 'intervals');
    expect(home.length).toBeGreaterThan(0);
    for (const c of home) {
      expect(c.kind).toBe('main');
      expect(hasEquipment(c, new Set(HOME_BARE.equipment)), c.id).toBe(true);
      expect(c.tags.some((t) => excluded.includes(t as ExcludableTag)), c.id).toBe(false);
      expect(c.noise, c.id).toBe('quiet');
    }
    expect(freeCandidates(p, CATALOG, 'nowhere', 'strength')).toEqual([]);
  });

  it('interval mode: chosen stations × rounds with work/rest from the rules, plus warm-up and cool-down', () => {
    const [a, b] = freeCandidates(profile, CATALOG, 'home', 'intervals');
    const res = buildFreeWorkout({
      spec: { locationId: 'home', exerciseIds: [a!.id, b!.id], format: { mode: 'intervals', workSec: 25, rounds: 3 } },
      profile,
      catalog: CATALOG,
      lastLoads: new Map(),
    });
    if (!res.ok) throw new Error(res.reasonCodes.join());
    const w = res.workout;
    expect(w).toMatchObject({ template: 'FREE', mode: 'intervals', intervals: { workSec: 25, restSec: 35, rounds: 3 } });
    const work = w.steps.filter((s) => s.type === 'timed' && s.kind === 'work');
    expect(work).toHaveLength(6);
    expect(work.every((s) => s.type === 'timed' && s.durationMs === 25_000)).toBe(true);
    expect(w.steps[0]).toMatchObject({ kind: 'warmup' });
    expect(w.steps.at(-1)).toMatchObject({ kind: 'cooldown' });
    expect(w.estimatedSec).toBe(120 + 6 * 60 + 180);
  });

  it('strength mode: sets × reps target and the last confirmed load as suggestion', () => {
    const card = freeCandidates(profile, CATALOG, 'gym', 'strength').find((c) => c.loadBasis === 'machine_stack');
    if (!card) throw new Error('no machine exercise');
    const equipment = primaryEquipment(card, new Set(GYM.equipment));
    const res = buildFreeWorkout({
      spec: { locationId: 'gym', exerciseIds: [card.id], format: { mode: 'strength', sets: 3, reps: 10 } },
      profile,
      catalog: CATALOG,
      lastLoads: new Map([[`${card.id}|${equipment}`, 35]]),
    });
    if (!res.ok) throw new Error(res.reasonCodes.join());
    const sets = res.workout.steps.filter((s) => s.type === 'set');
    expect(sets).toHaveLength(3);
    expect(sets.every((s) => s.type === 'set' && s.targetRepMin === 10 && s.targetRepMax === 10 && s.suggestedLoadKg === 35)).toBe(true);
    expect(res.workout).toMatchObject({ template: 'FREE', mode: 'strength' });
  });

  it('refuses exercises that are not allowed here, duplicates and blocked profiles', () => {
    const machine = CATALOG.exercises.find((c) => c.category === 'machines' && c.kind === 'main');
    const build = (spec: FreeWorkoutSpec, p = profile) => buildFreeWorkout({ spec, profile: p, catalog: CATALOG, lastLoads: new Map() });
    const strength = { mode: 'strength', sets: 2, reps: 8 } as const;
    expect(build({ locationId: 'home', exerciseIds: [machine!.id], format: strength })).toEqual({ ok: false, reasonCodes: ['exercise_unavailable'] });
    expect(build({ locationId: 'gym', exerciseIds: [machine!.id, machine!.id], format: strength })).toEqual({ ok: false, reasonCodes: ['invalid_free_workout'] });
    const blocked = makeProfile({ safety: { doctorProhibition: true, symptomsOnExertion: false, currentPain: false, specialConditions: false, unsure: false } });
    expect(build({ locationId: 'home', exerciseIds: ['bw.march'], format: strength }, blocked)).toEqual({ ok: false, reasonCodes: ['safety_doctor_prohibition'] });
  });
});

describe('personal template schema', () => {
  const base = {
    schemaVersion: 1,
    id: '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b',
    profileId: profile.id,
    name: '  Сутрешна  ',
    locationId: 'home',
    exerciseIds: ['bw.march'],
    format: { mode: 'intervals', workSec: 20, rounds: 2 },
    createdAtUtc: '2027-01-04T08:00:00.000Z',
    updatedAtUtc: '2027-01-04T08:00:00.000Z',
  };

  it('accepts a valid template and trims the name', () => {
    expect(WorkoutTemplate.parse(base).name).toBe('Сутрешна');
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a name over 40 characters', { name: 'я'.repeat(41) }],
    ['no exercises', { exerciseIds: [] }],
    ['more than 10 exercises', { exerciseIds: Array.from({ length: 11 }, (_, i) => `bw.x${i}`) }],
    ['a duplicate exercise', { exerciseIds: ['bw.march', 'bw.march'] }],
    ['work seconds outside the rules', { format: { mode: 'intervals', workSec: 45, rounds: 2 } }],
    ['zero sets', { format: { mode: 'strength', sets: 0, reps: 8 } }],
  ])('rejects %s', (_name, patch) => {
    expect(WorkoutTemplate.safeParse({ ...base, ...patch }).success).toBe(false);
  });
});
