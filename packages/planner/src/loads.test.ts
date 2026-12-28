import type { SessionRecord, SetSessionStep } from '@fc/contracts';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decideLoadProgression, performancesFrom } from './adapt';
import { availableLoadsFor, loadStepGroupOf } from './loads';
import { editSavedSet } from './session-record';

const session = JSON.parse(
  readFileSync(new URL('../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
) as SessionRecord;

describe('available load steps', () => {
  const steps = { dumbbells: [2, 4, 6, 8, 10, 12.5], machine_leg_press: [5], barbell: [2.5] };

  it('lists owned weights for dumbbells and kettlebells', () => {
    expect(availableLoadsFor(steps, 'dumbbells', 10)).toEqual([2, 4, 6, 8, 10, 12.5]);
    expect(loadStepGroupOf('kettlebell')?.kind).toBe('list');
  });

  it('adds exactly one increment on a stack or bar', () => {
    expect(availableLoadsFor(steps, 'machine_leg_press', 40)).toEqual([45]);
    expect(availableLoadsFor(steps, 'barbell', 41.25)).toEqual([43.75]);
    expect(availableLoadsFor(steps, 'barbell', undefined)).toBeUndefined();
  });

  it('knows nothing about equipment without entered steps or with inverted load', () => {
    expect(availableLoadsFor(steps, 'kettlebell', 12)).toBeUndefined();
    expect(availableLoadsFor({ assisted_pullup_machine: [5] }, 'assisted_pullup_machine', 20)).toBeUndefined();
    expect(availableLoadsFor(steps, undefined, 20)).toBeUndefined();
  });

  it('an increment proposal still respects the maximum step ratio', () => {
    const perf = (load: number) => ({
      localDate: '2027-01-04',
      exerciseId: 'm.leg_press',
      equipment: 'machine_leg_press',
      loadKg: load,
      discomfort: 'none' as const,
      effort: 5,
      workingSets: [{ type: 'set', id: 'a', exerciseId: 'm.leg_press', exerciseVersion: 1, setType: 'working', targetRepMin: 8, targetRepMax: 12, perSide: false, loadBasis: 'machine_stack', restTargetSec: 90, completion: 'completed', actualReps: 12, loadKg: load, repsInReserve: 3, technique: 'good' } as SetSessionStep],
    });
    const heavy = [perf(40), perf(40)];
    expect(decideLoadProgression({ performances: heavy, availableLoads: availableLoadsFor(steps, 'machine_leg_press', 40) }).change).toEqual({
      kind: 'load',
      exerciseId: 'm.leg_press',
      fromKg: 40,
      toKg: 45,
    });
    const light = [perf(20), perf(20)];
    expect(decideLoadProgression({ performances: light, availableLoads: availableLoadsFor(steps, 'machine_leg_press', 20) }).reasonCode).toBe('step_too_large');
  });
});

describe('correcting a saved set', () => {
  const NOW = Date.parse('2027-01-08T18:00:00.000Z');

  it('updates reps and load, keeps the session id and stamps the update time', () => {
    const fixed = editSavedSet(session, 'e1s1', { actualReps: 8, loadKg: 17.5 }, session.localDate, NOW);
    expect(fixed?.sessionId).toBe(session.sessionId);
    expect(fixed?.updatedAtUtc).toBe('2027-01-08T18:00:00.000Z');
    expect(fixed?.steps.find((s) => s.id === 'e1s1')).toMatchObject({ actualReps: 8, loadKg: 17.5 });
    expect(performancesFrom([fixed!], 'm.seated_row')[0]?.workingSets[0]?.actualReps).toBe(8);
  });

  it('only on the same day, only completed sets and only sane values', () => {
    expect(editSavedSet(session, 'e1s1', { actualReps: 8 }, '2027-01-09', NOW)).toBeUndefined();
    expect(editSavedSet(session, 'w1', { actualReps: 8 }, session.localDate, NOW)).toBeUndefined();
    expect(editSavedSet(session, 'e1s2', { actualReps: 8 }, session.localDate, NOW)).toBeUndefined();
    expect(editSavedSet(session, 'e1s1', { actualReps: -1 }, session.localDate, NOW)).toBeUndefined();
    expect(editSavedSet(session, 'e1s1', { actualReps: 8, loadKg: 900 }, session.localDate, NOW)).toBeUndefined();
  });
});
