import type { ExcludableTag, Plan, Profile } from '@fc/contracts';
import { CATALOG, getExercise } from '@fc/content';
import { describe, expect, it } from 'vitest';
import { generatePlan } from './generate';
import { replan } from './replan';
import { GYM, HOME_BARE, PLAN_ID, makeProfile } from './test-fixtures';
import { changeDay, templateForPlace } from './today';

const MONDAY = '2027-01-04';

function planFor(profile: Profile): Plan {
  const res = generatePlan({ profile, catalog: CATALOG, startDate: MONDAY, seed: 'today', planId: PLAN_ID, createdAtUtc: '2027-01-04T08:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

const twoPlaces = (over: Partial<Profile> = {}) => makeProfile({ locations: [HOME_BARE, GYM], ...over });

function change(profile: Profile, override: { locationId: string; minutes: number; light: boolean }, date = MONDAY, plan = planFor(profile)) {
  return { plan, res: changeDay({ plan, profile, catalog: CATALOG, date, override, history: [] }) };
}

describe('"Промени днес"', () => {
  it('rebuilds only today with the new place and length as a new revision', () => {
    const profile = twoPlaces();
    const { plan, res } = change(profile, { locationId: 'gym', minutes: 30, light: false });
    if (!res.ok) throw new Error(res.reasonCodes.join());
    expect(res.plan.revision).toBe(plan.revision + 1);
    expect(res.day).toMatchObject({ date: MONDAY, template: 'G', locationId: 'gym', plannedMinutes: 30 });
    expect(res.day.flags).toContain('changed_today');
    expect(res.day.workout?.reasonCodes).toContain('changed_today');
    expect(res.day.workout?.plannedMinutes).toBe(30);
    expect(res.plan.days.filter((d) => d.date !== MONDAY)).toEqual(plan.days.filter((d) => d.date !== MONDAY));
    expect(res.plan.progression).toEqual(plan.progression);
  });

  it('a light day uses the light variant; switching it off never overrides a rule-based light day', () => {
    const profile = twoPlaces();
    const { res } = change(profile, { locationId: 'home', minutes: 15, light: true });
    expect(res.ok && res.day.workout?.intensity).toBe('light');
    expect(res.ok && res.day.workout?.intervals?.workSec).toBe(20);
    const plan = planFor(profile);
    const deloadDay = plan.days.find((d) => d.flags.includes('deload') && d.kind === 'training');
    if (!deloadDay) throw new Error('no deload day');
    const again = changeDay({ plan, profile, catalog: CATALOG, date: deloadDay.date, override: { locationId: 'home', minutes: 30, light: false }, history: [] });
    expect(again.ok && again.day.workout?.intensity).toBe('light');
  });

  it('respects exclusions and equipment exactly like normal generation', () => {
    const excluded: ExcludableTag[] = ['floor', 'jumping', 'kneeling', 'overhead'];
    const profile = twoPlaces({ excludedTags: excluded });
    const { res } = change(profile, { locationId: 'gym', minutes: 45, light: false });
    if (!res.ok) throw new Error(res.reasonCodes.join());
    const cards = (res.day.workout?.steps ?? []).flatMap((s) => (s.exerciseId ? [getExercise(s.exerciseId)] : []));
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) {
      expect(c?.tags.some((t) => excluded.includes(t as ExcludableTag)), c?.id).toBe(false);
      expect(c?.impact, c?.id).not.toBe('high');
    }
  });

  it('a mixed-style day moved to the gym becomes a strength day', () => {
    const { res } = change(twoPlaces({ trainingStyle: 'mixed' }), { locationId: 'gym', minutes: 30, light: false });
    expect(res.ok && res.day).toMatchObject({ template: 'FA', mode: 'strength' });
  });

  it('re-planning keeps the changed day', () => {
    const profile = twoPlaces();
    const { res } = change(profile, { locationId: 'gym', minutes: 45, light: true });
    if (!res.ok) throw new Error(res.reasonCodes.join());
    const later = replan({ plan: res.plan, profile, catalog: CATALOG, fromDate: MONDAY, history: [] });
    expect(later.days.find((d) => d.date === MONDAY)).toEqual(res.day);
  });

  it.each([
    ['a rest day', { locationId: 'home', minutes: 15, light: false }, '2027-01-05', 'not_training_day'],
    ['minutes outside the schedule choices', { locationId: 'home', minutes: 20, light: false }, MONDAY, 'invalid_minutes'],
    ['an unknown place', { locationId: 'park', minutes: 15, light: false }, MONDAY, 'unknown_location'],
  ])('refuses %s', (_name, override, date, reason) => {
    const { res } = change(twoPlaces(), override, date);
    expect(res).toEqual({ ok: false, reasonCodes: [reason] });
  });

  it('refuses when safety answers block training', () => {
    const plan = planFor(twoPlaces());
    const blocked = twoPlaces({ safety: { doctorProhibition: false, symptomsOnExertion: false, currentPain: true, specialConditions: false, unsure: false } });
    const { res } = change(blocked, { locationId: 'home', minutes: 15, light: false }, MONDAY, plan);
    expect(res).toEqual({ ok: false, reasonCodes: ['safety_current_pain'] });
  });

  it('maps templates to the place like the calendar does', () => {
    expect(templateForPlace('A', 'intervals', GYM)).toBe('G');
    expect(templateForPlace('G', 'intervals', HOME_BARE)).toBe('A');
    expect(templateForPlace('R', 'intervals', GYM)).toBe('R');
    expect(templateForPlace('CARDIO', 'strength', GYM)).toBe('CARDIO');
    expect(templateForPlace('UPPER', 'intervals', HOME_BARE)).toBe('A');
  });
});
