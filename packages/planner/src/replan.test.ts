import type { SessionRecord } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from './generate';
import { applyDecision, lastLoadsFrom, replan } from './replan';
import { RULES_VERSION } from './rules';
import { GYM, PLAN_ID, day, makeProfile } from './test-fixtures';

const session = JSON.parse(
  readFileSync(new URL('../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
) as SessionRecord;

function plan(profile = makeProfile()) {
  const res = generatePlan({ profile, catalog: CATALOG, startDate: '2027-01-04', seed: 'r', planId: PLAN_ID, createdAtUtc: '2027-01-04T08:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

describe('replanning', () => {
  it('last loads use the most recent completed working set per exercise and equipment', () => {
    const later = { ...session, endedAtUtc: '2027-01-08T16:41:00.000Z', steps: session.steps.map((s) => (s.type === 'set' && s.id === 'e1s1' ? { ...s, loadKg: 25 } : s)) };
    expect(lastLoadsFrom([later, session]).get('m.seated_row|cable_station')).toBe(25);
  });

  it('confirmed work/rest progression changes only the upcoming seven days and bumps the revision', () => {
    const p = plan();
    const next = applyDecision({
      plan: p,
      profile: makeProfile(),
      catalog: CATALOG,
      decision: {
        rulesVersion: RULES_VERSION,
        action: 'propose_progression',
        reasonCode: 'ready_to_progress',
        requiresConfirmation: true,
        confirmed: true,
        change: { kind: 'work_rest', fromWorkSec: 20, toWorkSec: 25 },
        next: { ...p.progression, workSec: 25 },
      },
      fromDate: '2027-01-11',
      history: [],
    });
    expect(next.revision).toBe(p.revision + 1);
    const upcoming = next.days.filter((d) => d.date >= '2027-01-11' && d.date <= '2027-01-17' && d.workout?.intervals && d.workout.intensity === 'normal');
    expect(upcoming.length).toBeGreaterThan(0);
    expect(upcoming.every((d) => d.workout!.intervals!.workSec === 25)).toBe(true);
    expect(next.days.find((d) => d.date === '2027-01-04')).toEqual(p.days.find((d) => d.date === '2027-01-04'));
  });

  it('a confirmed load step becomes the suggested load of the next sessions', () => {
    const profile = makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(2, 'gym', 45), day(5, 'gym', 45)] });
    const p = plan(profile);
    const next = applyDecision({
      plan: p,
      profile,
      catalog: CATALOG,
      decision: {
        rulesVersion: RULES_VERSION,
        action: 'propose_load_increase',
        reasonCode: 'ready_to_progress',
        requiresConfirmation: true,
        confirmed: true,
        change: { kind: 'load', exerciseId: 'm.seated_row', fromKg: 20, toKg: 22.5 },
      },
      fromDate: '2027-01-04',
      history: [session],
    });
    const sets = next.days.flatMap((d) => d.workout?.steps ?? []).filter((s) => s.type === 'set' && s.exerciseId === 'm.seated_row' && s.setType === 'working');
    expect(sets.length).toBeGreaterThan(0);
    expect(sets.every((s) => s.type === 'set' && s.suggestedLoadKg === 22.5)).toBe(true);
  });

  it('replan without decisions keeps the progression and reuses history loads', () => {
    const p = plan();
    expect(replan({ plan: p, profile: makeProfile(), catalog: CATALOG, fromDate: '2027-01-11', history: [] }).progression).toEqual(p.progression);
  });
});
