import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isoWeekday, localDateOf } from './dates';
import { createSessionRecord, finalizeTimedSession } from './session-record';
import { createTimedRuntime, reduceTimed } from './timed-runtime';
import type { Workout } from '@fc/contracts';

describe('dates – Europe/Sofia with DST', () => {
  it('maps instants around DST changes to the correct local date', () => {
    expect(localDateOf(Date.parse('2027-03-27T22:30:00Z'), 'Europe/Sofia')).toBe('2027-03-28');
    expect(localDateOf(Date.parse('2027-03-28T21:30:00Z'), 'Europe/Sofia')).toBe('2027-03-29');
    expect(localDateOf(Date.parse('2027-10-30T21:30:00Z'), 'Europe/Sofia')).toBe('2027-10-31');
    expect(localDateOf(Date.parse('2027-10-31T21:30:00Z'), 'Europe/Sofia')).toBe('2027-10-31');
  });

  it('date arithmetic is DST-proof', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(daysBetween('2027-03-20', '2027-04-03')).toBe(14);
    expect(isoWeekday('2027-01-04')).toBe(1);
    expect(isoWeekday('2027-01-10')).toBe(7);
  });

  it('a finished session keeps its local day even if the device timezone changes later', () => {
    const workout: Workout = {
      template: 'A',
      mode: 'intervals',
      intensity: 'normal',
      plannedMinutes: 15,
      estimatedSec: 60,
      steps: [{ type: 'timed', id: 'r1s1', kind: 'work', exerciseId: 'bw.march', durationMs: 60_000 }],
      missingPatterns: [],
      reasonCodes: [],
    };
    const startUtc = Date.parse('2027-03-27T22:10:00Z');
    const rec = createSessionRecord({
      sessionId: '1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      profileId: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
      workout,
      timezone: 'Europe/Sofia',
      sourceDevice: 'phone',
      nowUtcMs: startUtc,
      versionOf: () => 1,
    });
    let rt = reduceTimed(createTimedRuntime([60_000]), { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'complete', at: 60_000 });
    const done = finalizeTimedSession(rec, rt, 60_000, startUtc + 60_000, startUtc, { confirmedWorkCount: 1 });
    expect(done.localDate).toBe('2027-03-28');
    const movedToLondon = { ...done, timezone: 'Europe/London' };
    expect(movedToLondon.localDate).toBe('2027-03-28');
    expect(done.steps[0]?.completion).toBe('completed');
  });

  it('elapsed but unconfirmed work intervals stay "unconfirmed"', () => {
    const workout: Workout = {
      template: 'A',
      mode: 'intervals',
      intensity: 'normal',
      plannedMinutes: 15,
      estimatedSec: 120,
      steps: [
        { type: 'timed', id: 'a', kind: 'work', exerciseId: 'bw.march', durationMs: 20_000 },
        { type: 'timed', id: 'b', kind: 'rest', durationMs: 40_000 },
        { type: 'timed', id: 'c', kind: 'work', exerciseId: 'bw.march', durationMs: 20_000 },
        { type: 'timed', id: 'd', kind: 'rest', durationMs: 40_000 },
      ],
      missingPatterns: [],
      reasonCodes: [],
    };
    const rec = createSessionRecord({
      sessionId: '1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      profileId: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
      workout,
      timezone: 'Europe/Sofia',
      sourceDevice: 'phone',
      nowUtcMs: 0,
      versionOf: () => 1,
    });
    let rt = reduceTimed(createTimedRuntime([20_000, 40_000, 20_000, 40_000]), { type: 'start', at: 0 });
    rt = reduceTimed(rt, { type: 'stop', at: 70_000 });
    const done = finalizeTimedSession(rec, rt, 70_000, 70_000, 0, {});
    expect(done.steps.map((s) => s.completion)).toEqual(['unconfirmed', 'completed', 'partial', 'skipped']);
    expect(done.state).toBe('stopped');
  });
});
