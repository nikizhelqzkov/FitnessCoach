import { CATALOG } from '@fc/content';
import type { Plan, SessionRecord, SetSessionStep } from '@fc/contracts';
import { editSavedSet, generatePlan, strengthReport } from '@fc/planner';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GYM, PLAN_ID, day, makeProfile } from '../../../planner/src/test-fixtures';
import { decideAfterSession } from './adaptation';
import { makeTemplate } from './templates';

const fixture = JSON.parse(
  readFileSync(new URL('../../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
) as SessionRecord;

const profile = makeProfile({ trainingStyle: 'fitness', locations: [GYM], schedule: [day(2, 'gym', 45), day(5, 'gym', 45)] });

function plan(): Plan {
  const res = generatePlan({ profile, catalog: CATALOG, startDate: '2027-01-04', seed: 'a', planId: PLAN_ID, createdAtUtc: '2027-01-04T08:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

/** Two clean working sets of 10 reps (top of an 8–10 range) at 20 kg on the cable station. */
function session(id: string, date: string, over: Partial<SessionRecord> = {}): SessionRecord {
  const set = (setId: string): SetSessionStep => ({
    type: 'set',
    id: setId,
    exerciseId: 'm.seated_row',
    exerciseVersion: 1,
    equipment: 'cable_station',
    setType: 'working',
    targetRepMin: 8,
    targetRepMax: 10,
    perSide: false,
    loadBasis: 'machine_stack',
    restTargetSec: 90,
    completion: 'completed',
    actualReps: 10,
    loadKg: 20,
    repsInReserve: 3,
    technique: 'good',
  });
  return {
    ...fixture,
    sessionId: id,
    localDate: date,
    planDate: date,
    endedAtUtc: `${date}T16:41:00.000Z`,
    updatedAtUtc: `${date}T16:41:00.000Z`,
    feedback: { effort: 5, technique: 'good', discomfort: 'none' },
    steps: [set('e1s1'), set('e1s2')],
    ...over,
  };
}

const first = session('1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c51', '2027-01-05');
const second = session('1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c52', '2027-01-08');

describe('adaptation after a session', () => {
  it('uses the load steps entered in the profile: one stack increment', () => {
    const p = decideAfterSession({ record: second, history: [first], plan: plan(), profile: { ...profile, loadSteps: { cable_station: [2.5] } }, today: '2027-01-08' });
    expect(p).toMatchObject({ action: 'propose_load_increase', requiresConfirmation: true, change: { kind: 'load', exerciseId: 'm.seated_row', fromKg: 20, toKg: 22.5 } });
  });

  it('without load steps it asks for them instead of guessing', () => {
    const p = decideAfterSession({ record: second, history: [first], plan: plan(), profile, today: '2027-01-08' });
    expect(p.reasonCode).toBe('missing_load_steps');
  });

  it('correcting 10 → 8 reps changes both the report and the next proposal', () => {
    const withSteps = { ...profile, loadSteps: { cable_station: [2.5] } };
    expect(strengthReport(second)).toEqual({ reps: 20, volumeKg: 400 });
    const fixed = editSavedSet(second, 'e1s1', { actualReps: 8, loadKg: 20 }, '2027-01-08', Date.parse('2027-01-08T18:00:00.000Z'));
    if (!fixed) throw new Error('edit refused');
    expect(strengthReport(fixed)).toEqual({ reps: 18, volumeKg: 360 });
    const p = decideAfterSession({ record: fixed, history: [first, second], plan: plan(), profile: withSteps, today: '2027-01-08' });
    expect(p).toMatchObject({ action: 'keep', reasonCode: 'criteria_not_met' });
    expect(p.change).toBeUndefined();
  });

  it('free workouts never trigger or feed plan adaptation', () => {
    const withSteps = { ...profile, loadSteps: { cable_station: [2.5] } };
    const free = { ...second, template: 'FREE' as const };
    expect(decideAfterSession({ record: free, history: [first], plan: plan(), profile: withSteps, today: '2027-01-08' }).reasonCode).toBe('free_session');
    const freeBefore = { ...first, template: 'FREE' as const };
    expect(decideAfterSession({ record: second, history: [freeBefore], plan: plan(), profile: withSteps, today: '2027-01-08' }).action).toBe('keep');
  });
});

describe('personal templates', () => {
  const spec = { locationId: 'gym', exerciseIds: ['m.seated_row'], format: { mode: 'strength', sets: 3, reps: 10 } } as const;
  const base = { id: '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b', profileId: profile.id, nowUtc: '2027-01-04T08:00:00.000Z' };

  it('creates a valid template', () => {
    const res = makeTemplate({ ...base, name: ' Гръб ', spec: { ...spec, exerciseIds: [...spec.exerciseIds] } });
    expect(res.ok && res.template).toMatchObject({ name: 'Гръб', schemaVersion: 1, format: { mode: 'strength', sets: 3, reps: 10 } });
  });

  it('explains a missing name separately from other problems', () => {
    expect(makeTemplate({ ...base, name: ' ', spec: { ...spec, exerciseIds: ['m.seated_row'] } })).toEqual({ ok: false, errorKey: 'free.nameRequired' });
    expect(makeTemplate({ ...base, name: 'Гръб', spec: { ...spec, exerciseIds: [] } })).toEqual({ ok: false, errorKey: 'free.invalid' });
  });
});
