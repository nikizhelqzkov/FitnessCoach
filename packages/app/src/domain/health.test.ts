import { readFileSync } from 'node:fs';
import type { Measurement, SessionRecord } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { importedWeights, pendingBatch, toHealthWeight, toHealthWorkout } from './health';
import { manualMeasurement } from './measurements';

const session = JSON.parse(
  readFileSync(new URL('../../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
) as SessionRecord;
const PROFILE_ID = session.profileId;
const NOW = Date.parse('2027-01-10T09:00:00.000Z');

function measurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    ...manualMeasurement('weight', 80.5, {
      id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
      profileId: PROFILE_ID,
      nowUtc: '2027-01-09T06:00:00.000Z',
      localDate: '2027-01-09',
    }),
    ...overrides,
  };
}

describe('Health Connect mapping', () => {
  it('a finished workout keeps its id as clientRecordId and its last update as version', () => {
    const record: SessionRecord = { ...session, state: 'completed', startedAtUtc: '2027-01-05T07:00:00.000Z', endedAtUtc: '2027-01-05T07:40:00.000Z' };
    expect(toHealthWorkout(record, 'Цяло тяло A')).toEqual({
      id: record.sessionId,
      version: Date.parse(record.updatedAtUtc),
      title: 'Цяло тяло A',
      mode: record.mode,
      device: 'watch',
      startMs: Date.parse('2027-01-05T07:00:00.000Z'),
      endMs: Date.parse('2027-01-05T07:40:00.000Z'),
      timezone: record.timezone,
    });
  });

  it('a stopped workout without an end time ends after the elapsed time; unfinished or empty ones are skipped', () => {
    const stopped: SessionRecord = { ...session, state: 'stopped', startedAtUtc: '2027-01-05T07:00:00.000Z', elapsedMs: 600_000 };
    delete stopped.endedAtUtc;
    expect(toHealthWorkout(stopped, 'x')?.endMs).toBe(Date.parse('2027-01-05T07:10:00.000Z'));
    expect(toHealthWorkout({ ...stopped, sourceDevice: 'web' }, 'x')?.device).toBe('phone');
    expect(toHealthWorkout({ ...session, state: 'running' }, 'x')).toBeUndefined();
    const noStart: SessionRecord = { ...session, state: 'completed' };
    delete noStart.startedAtUtc;
    expect(toHealthWorkout(noStart, 'x')).toBeUndefined();
    expect(toHealthWorkout({ ...stopped, elapsedMs: 0 }, 'x')).toBeUndefined();
  });

  it('only manual weights are written; an edit raises the version', () => {
    const m = measurement();
    expect(toHealthWeight(m, 'Europe/Sofia')).toEqual({
      id: m.id,
      version: Date.parse('2027-01-09T06:00:00.000Z'),
      kg: 80.5,
      timeMs: Date.parse('2027-01-09T06:00:00.000Z'),
      timezone: 'Europe/Sofia',
    });
    expect(toHealthWeight({ ...m, updatedAtUtc: '2027-01-09T07:00:00.000Z' }, 'Europe/Sofia')?.version).toBe(Date.parse('2027-01-09T07:00:00.000Z'));
    expect(toHealthWeight({ ...m, source: 'health_connect', externalId: 'hc-1' }, 'Europe/Sofia')).toBeUndefined();
    expect(toHealthWeight({ ...m, type: 'waist', unit: 'cm' }, 'Europe/Sofia')).toBeUndefined();
  });

  it('writes only what the user allowed and what is new or changed since the last write', () => {
    const m = measurement();
    const ctx = { access: ['write_exercise', 'write_weight'] as const, synced: new Map<string, number>(), title: () => 'FA', timezone: 'Europe/Sofia' };
    const all = pendingBatch([session], [m], ctx);
    expect(all.workouts.map((w) => w.id)).toEqual([session.sessionId]);
    expect(all.weights.map((w) => w.id)).toEqual([m.id]);
    const synced = new Map([...all.workouts, ...all.weights].map((x) => [x.id, x.version]));
    expect(pendingBatch([session], [m], { ...ctx, synced })).toEqual({ workouts: [], weights: [] });
    const edited = { ...m, value: 80.1, updatedAtUtc: '2027-01-09T08:00:00.000Z' };
    expect(pendingBatch([session], [edited], { ...ctx, synced }).weights.map((w) => w.kg)).toEqual([80.1]);
    expect(pendingBatch([session], [m], { ...ctx, access: ['read_weight'] })).toEqual({ workouts: [], weights: [] });
  });

  it('imports external weights once, with their source and external id, skipping implausible values', () => {
    let next = 0;
    const ctx = { profileId: PROFILE_ID, nowUtcMs: NOW, timezone: 'Europe/Sofia', newId: () => `0a0b0c0d-0e0f-4a1b-8c2d-00000000000${++next}` };
    const existing = [measurement({ source: 'health_connect', externalId: 'hc-old' })];
    const incoming = [
      { externalId: 'hc-old', kg: 80, timeMs: NOW - 86_400_000 },
      { externalId: 'hc-new', kg: 79.86, timeMs: Date.parse('2027-01-09T22:30:00.000Z') },
      { externalId: 'hc-new', kg: 79.86, timeMs: Date.parse('2027-01-09T22:30:00.000Z') },
      { externalId: 'hc-bad', kg: 3, timeMs: NOW },
    ];
    expect(importedWeights(existing, incoming, ctx)).toEqual([
      {
        schemaVersion: 1,
        id: '0a0b0c0d-0e0f-4a1b-8c2d-000000000001',
        profileId: PROFILE_ID,
        type: 'weight',
        value: 79.9,
        unit: 'kg',
        measuredAtUtc: '2027-01-09T22:30:00.000Z',
        localDate: '2027-01-10',
        source: 'health_connect',
        externalId: 'hc-new',
        updatedAtUtc: '2027-01-10T09:00:00.000Z',
      },
    ]);
  });
});
