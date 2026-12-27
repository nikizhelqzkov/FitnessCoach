import type { Equipment } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import { generatePlan } from '@fc/planner';
import { describe, expect, it } from 'vitest';
import { STEPS, emptyDraft, stepComplete, toProfile, visibleSteps, type OnboardingDraft } from './onboarding';

function filled(): OnboardingDraft {
  return {
    ...emptyDraft(),
    adultConfirmed: true,
    age: 35,
    goal: 'consistency',
    styleChoice: 'calisthenics',
    weightExperience: 'beginner',
    schedule: [
      { weekday: 6, locationId: 'home', minutes: 15, mode: 'auto' },
      { weekday: 1, locationId: 'home', minutes: 15, mode: 'auto' },
      { weekday: 3, locationId: 'home', minutes: 15, mode: 'auto' },
    ],
  };
}

describe('onboarding draft', () => {
  it('blocks progress until required answers exist', () => {
    const d = emptyDraft();
    expect(stepComplete('age', d)).toBe(false);
    expect(stepComplete('age', { ...d, adultConfirmed: true, age: 17 })).toBe(false);
    expect(stepComplete('body', d)).toBe(true);
    expect(stepComplete('schedule', d)).toBe(false);
    expect(stepComplete('style', { ...d, styleChoice: 'suggest' })).toBe(true);
    expect(stepComplete('styleConfirm', { ...d, styleChoice: 'suggest' })).toBe(false);
    expect(stepComplete('styleConfirm', { ...d, styleChoice: 'suggest', confirmedStyle: 'mixed' })).toBe(true);
    expect(visibleSteps(d)).not.toContain('styleConfirm');
    expect(visibleSteps({ ...d, styleChoice: 'suggest' })).toContain('styleConfirm');
  });

  it('a complete draft passes every step and yields a valid profile and plan', () => {
    const d = filled();
    expect(STEPS.every((s) => stepComplete(s, d))).toBe(true);
    const profile = toProfile(d, {
      id: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
      nowUtc: '2027-01-04T08:00:00.000Z',
      timezone: 'Europe/Sofia',
    });
    expect(profile.schedule.map((s) => s.weekday)).toEqual([1, 3, 6]);
    expect(profile.dailyActivity).toBe('sedentary');
    const res = generatePlan({
      profile,
      catalog: CATALOG,
      startDate: '2027-01-04',
      seed: 's',
      planId: '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b',
      createdAtUtc: '2027-01-04T08:00:00.000Z',
    });
    expect(res.status).toBe('ok');
  });

  it('unknown answers pick the easy option, never omit the safety answers', () => {
    const profile = toProfile(filled(), { id: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21', nowUtc: '2027-01-04T08:00:00.000Z', timezone: 'Europe/Sofia' });
    expect(profile.chairStandComfort).toBe('unknown');
    expect(profile.safety).toEqual(emptyDraft().safety);
  });

  it('stable supports count only after explicit confirmation', () => {
    const meta = { id: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21', nowUtc: '2027-01-04T08:00:00.000Z', timezone: 'Europe/Sofia' };
    const base = filled();
    const home = { ...base.locations[0]!, equipment: ['wall', 'chair', 'dumbbells'] as Equipment[] };
    const withGear = { ...base, locations: [home] };
    expect(toProfile(withGear, meta).locations[0]!.equipment).toEqual(['dumbbells']);
    expect(toProfile({ ...withGear, supportsConfirmed: { home: true } }, meta).locations[0]!.equipment).toEqual(['wall', 'chair', 'dumbbells']);
  });
});
